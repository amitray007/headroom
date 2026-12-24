import { describe, expect, test } from "bun:test";

import { ConnectorError, type Identity } from "../connector.ts";
import { CredentialStore } from "../credentials.ts";
import { createKeyring, generateKeyHex, parseKeyHex } from "../crypto/index.ts";
import { openDatabase } from "../db/index.ts";
import { LeaseStore } from "../leases.ts";
import { AttemptStore, ConnectionStore } from "../lifecycle.ts";
import { SnapshotStore } from "../snapshots.ts";
import {
  ConnectService,
  InvalidAttemptStateError,
  MethodUnavailableError,
  ProviderDisabledError,
} from "./connect.ts";
import { credentialFixture, FakeConnector, okCollect, partialCollect } from "./fake-connector.ts";

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error;
  }
}

function setup(options: { leaseWaitMs?: number } = {}) {
  const { db } = openDatabase({ path: ":memory:" });
  let now = 1_700_000_000_000;
  const clock = () => new Date(now);
  const keyring = createKeyring({ 1: parseKeyHex(generateKeyHex()) });
  const connector = new FakeConnector("codex");
  const connections = new ConnectionStore(db, clock);
  const credentials = new CredentialStore(db, keyring);
  const snapshots = new SnapshotStore(db, clock);
  const attempts = new AttemptStore(db, keyring, clock);
  const leases = new LeaseStore(db, clock);
  const service = new ConnectService({
    registry: { get: (p) => (p === "codex" ? connector : undefined), list: () => [connector] },
    attempts,
    connections,
    credentials,
    snapshots,
    leases,
    now: clock,
    attemptTtlMs: 60_000,
    ...options,
  });
  return {
    db,
    leases,
    service,
    attempts,
    connector,
    connections,
    credentials,
    snapshots,
    advance: (ms: number) => (now += ms),
  };
}

describe("ConnectService", () => {
  test("a method the host cannot run is refused before an attempt exists", async () => {
    const { service, connector } = setup();
    connector.unavailable.set("cli_login", {
      method: "cli_login",
      available: false,
      reason: "cli_not_installed",
      cli: "codex",
    });
    const error = await rejection(service.begin({ provider: "codex", method: "cli_login" }));
    expect(error).toBeInstanceOf(MethodUnavailableError);
    expect(error instanceof Error && error.message).toBe(
      "the codex CLI is not installed on the server",
    );
    expect(connector.calls).toEqual([]);
  });

  test("device flow: begin shows a code, poll waits, then credentials create a ready connection", async () => {
    const { service, connector, connections, credentials, snapshots, advance } = setup();
    const begun = await service.begin({ provider: "codex", method: "device_code" });
    expect(begun.state).toBe("awaiting_user");
    expect(begun.nextStep?.kind).toBe("device_code");
    expect(begun.pollAfterMs).toBeGreaterThan(0);

    const waiting = await service.poll(begun.id);
    expect(waiting.state).toBe("awaiting_user");
    expect(connector.calls.filter((c) => c === "poll")).toHaveLength(1);
    // Within the connector's poll interval the service does not ask the provider again.
    await service.poll(begun.id);
    expect(connector.calls.filter((c) => c === "poll")).toHaveLength(1);

    advance(5_001);
    connector.pollQueue.push({ status: "credentials", credential: credentialFixture() });
    const done = await service.poll(begun.id);
    expect(done.state).toBe("succeeded");
    expect(done.connectionId).not.toBeNull();
    const connection = connections.get(done.connectionId!)!;
    expect(connection.state).toBe("ready");
    expect(credentials.get(connection.id)?.secret).toEqual(credentialFixture().secret);
    expect(snapshots.latest(connection.id)?.metrics).toHaveLength(1);
    expect(connector.calls).toEqual([
      "begin:device_code",
      "poll",
      "poll",
      "identity",
      "capabilities",
      "collect",
    ]);
  });

  test("api key flow: submit input validates and records capabilities, snapshot and partial state", async () => {
    const { service, connector, connections, snapshots } = setup();
    connector.beginQueue.push({
      status: "next_step",
      nextStep: {
        kind: "api_key",
        keyPageUrl: "https://example.com/keys",
        fields: [{ name: "key", label: "API key", secret: true }],
      },
      privateState: null,
    });
    connector.collectQueue.push(partialCollect());
    const begun = await service.begin({ provider: "codex", method: "api_key" });
    expect(begun.state).toBe("awaiting_input");
    const done = await service.submit(begun.id, { kind: "api_key", values: { key: "k" } });
    expect(done.state).toBe("succeeded");
    const connection = connections.get(done.connectionId!)!;
    expect(connection.state).toBe("partial");
    expect(snapshots.capabilities(connection.id)).toHaveLength(1);
    const latest = snapshots.latest(connection.id)!;
    expect(latest.metrics.map((m) => m.availability).toSorted()).toEqual([
      "available",
      "not_authorized",
    ]);
    expect(latest.resetCredits).toHaveLength(1);
    expect(snapshots.latestRun(connection.id)?.outcome).toBe("partial");
  });

  test("a step awaiting input is polled when the connector asks, and may finish without input", async () => {
    const { service, connector, advance } = setup();
    connector.beginQueue.push({
      status: "next_step",
      nextStep: {
        kind: "paste_redirect",
        url: "https://example.com/authorize",
        expiresAt: 1_700_000_060_000,
        accepts: "url_or_code",
      },
      privateState: { attemptId: "cli-1" },
      pollAfterMs: 2000,
    });
    const begun = await service.begin({ provider: "codex", method: "api_key" });
    expect(begun.state).toBe("awaiting_input");
    expect(begun.pollAfterMs).toBeGreaterThan(0);
    // Inside the connector's interval the provider is left alone.
    await service.poll(begun.id);
    expect(connector.calls).not.toContain("poll");
    advance(2500);
    const stillWaiting = await service.poll(begun.id);
    expect(stillWaiting.state).toBe("awaiting_input");
    expect(stillWaiting.nextStep?.kind).toBe("paste_redirect");
    expect(connector.calls.filter((c) => c === "poll")).toHaveLength(1);
    // The fake answered "waiting" with a five-second interval; the next poll after it finds credentials.
    advance(5500);
    connector.pollQueue.push({ status: "credentials", credential: credentialFixture() });
    const done = await service.poll(begun.id);
    expect(done.state).toBe("succeeded");
    expect(connector.calls).not.toContain("submit:code");
  });

  test("a step awaiting input without a poll request is never polled", async () => {
    const { service, connector } = setup();
    connector.beginQueue.push({
      status: "next_step",
      nextStep: {
        kind: "api_key",
        keyPageUrl: "https://example.com/keys",
        fields: [{ name: "key", label: "API key", secret: true }],
      },
      privateState: null,
    });
    const begun = await service.begin({ provider: "codex", method: "api_key" });
    expect(begun.pollAfterMs).toBe(0);
    const same = await service.poll(begun.id);
    expect(same.state).toBe("awaiting_input");
    expect(connector.calls).not.toContain("poll");
  });

  test("connecting an identity that already exists reconnects it instead of duplicating", async () => {
    const { service, connector, connections, credentials } = setup();
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("first") });
    const first = await service.begin({ provider: "codex", method: "import" });
    connections.requireReconnect(first.connectionId!, "token_rejected");
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("second") });
    const second = await service.begin({ provider: "codex", method: "import" });
    expect(second.connectionId).toBe(first.connectionId);
    expect(connections.list()).toHaveLength(1);
    expect(connections.get(first.connectionId!)?.state).toBe("ready");
    expect(credentials.get(first.connectionId!)?.secret).toEqual(
      credentialFixture("second").secret,
    );
  });

  test("reconnect with a different identity fails with identity_mismatch and keeps old credentials", async () => {
    const { service, connector, connections, credentials } = setup();
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("first") });
    const first = await service.begin({ provider: "codex", method: "import" });
    connections.requireReconnect(first.connectionId!, "refresh_rejected");
    connector.identityResult = {
      providerAccountId: "someone-else",
      workspaceId: null,
      label: "X",
      assurance: "strong",
    };
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("second") });
    const attempt = await service.begin({
      provider: "codex",
      method: "import",
      connectionId: first.connectionId!,
    });
    expect(attempt.state).toBe("failed");
    expect(attempt.error).toContain("identity_mismatch");
    expect(connections.get(first.connectionId!)?.state).toBe("reconnect_required");
    expect(credentials.get(first.connectionId!)?.secret).toEqual(credentialFixture("first").secret);
  });

  test("a definitive failure during first collection removes the new connection", async () => {
    const { service, connector, connections } = setup();
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture() });
    connector.collectQueue.push(new ConnectorError("authentication_required", "usage says 401"));
    const attempt = await service.begin({ provider: "codex", method: "import" });
    expect(attempt.state).toBe("failed");
    expect(connections.list()).toHaveLength(0);
  });

  test("a transient failure during first collection still yields a partial connection", async () => {
    const { service, connector, connections } = setup();
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture() });
    connector.collectQueue.push(new ConnectorError("rate_limited", "429", 1000));
    const attempt = await service.begin({ provider: "codex", method: "import" });
    expect(attempt.state).toBe("succeeded");
    expect(connections.get(attempt.connectionId!)?.state).toBe("partial");
    expect(connections.get(attempt.connectionId!)?.lastSuccessAt).toBeNull();
  });

  test("denied approval fails, expired approval expires, cancel cancels, disabled provider refuses", async () => {
    const { service, connector } = setup();
    connector.beginQueue.push({
      status: "error",
      error: { category: "approval_denied", class: "definitive", message: "denied" },
    });
    expect((await service.begin({ provider: "codex", method: "device_code" })).state).toBe(
      "failed",
    );
    connector.beginQueue.push({
      status: "error",
      error: { category: "approval_expired", class: "definitive", message: "expired" },
    });
    expect((await service.begin({ provider: "codex", method: "device_code" })).state).toBe(
      "expired",
    );
    const live = await service.begin({ provider: "codex", method: "device_code" });
    const cancelled = await service.cancel(live.id);
    expect(cancelled.state).toBe("cancelled");
    expect(connector.calls).toContain("cancel");
    expect(await rejection(service.submit(live.id, { kind: "code", value: "x" }))).toBeInstanceOf(
      InvalidAttemptStateError,
    );
    expect(
      await rejection(service.begin({ provider: "claude", method: "device_code" })),
    ).toBeInstanceOf(ProviderDisabledError);
  });

  test("a connector that throws during begin fails the attempt instead of crashing", async () => {
    const { service, connector } = setup();
    connector.beginConnect = () => Promise.reject(new Error("socket hang up"));
    const attempt = await service.begin({ provider: "codex", method: "device_code" });
    expect(attempt.state).toBe("failed");
    expect(attempt.error).toContain("internal_error");
  });

  test("expiring a polled attempt asks the connector to clean up with the private state, then expires it", async () => {
    const { service, attempts, connector, advance } = setup();
    const cancelled: unknown[] = [];
    connector.cancelConnect = (privateState?: unknown) => {
      cancelled.push(privateState);
      return Promise.resolve();
    };
    const begun = await service.begin({ provider: "codex", method: "device_code" });
    advance(60_001);
    expect((await service.poll(begun.id)).state).toBe("expired");
    expect(cancelled).toEqual([{ deviceId: "dev-1" }]);
    expect(attempts.privateState(begun.id)).toBeNull();
    // Expiring again is a no-op: the connector is not asked twice.
    await service.expire(begun.id);
    expect(cancelled).toHaveLength(1);
  });

  test("expire still expires the attempt when the connector cleanup throws", async () => {
    const { service, attempts, connector, advance } = setup();
    connector.cancelConnect = () => Promise.reject(new Error("rm failed"));
    const begun = await service.begin({ provider: "codex", method: "device_code" });
    advance(60_001);
    expect(await rejection(service.expire(begun.id))).toBeInstanceOf(Error);
    expect(attempts.get(begun.id)?.state).toBe("expired");
  });

  test("cancel while the credentials are checked changes nothing, and the check finishes", async () => {
    const { service, attempts, connector } = setup();
    const { promise, resolve } = Promise.withResolvers<Identity>();
    const { promise: checking, resolve: started } = Promise.withResolvers<void>();
    connector.identity = () => {
      started();
      return promise;
    };
    const begun = await service.begin({ provider: "codex", method: "device_code" });
    connector.pollQueue.push({ status: "credentials", credential: credentialFixture() });
    const polled = service.poll(begun.id);
    await checking;
    expect((await service.cancel(begun.id)).state).toBe("validating");
    expect(connector.calls).not.toContain("cancel");
    resolve({
      providerAccountId: "acct-1",
      workspaceId: null,
      label: "Fake",
      assurance: "strong",
    });
    expect((await polled).state).toBe("succeeded");
    expect(attempts.get(begun.id)?.state).toBe("succeeded");
  });

  test("a definitive first-collection failure on a reconnect keeps the connection and asks to reconnect", async () => {
    const { service, connector, connections, credentials } = setup();
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("first") });
    const first = await service.begin({ provider: "codex", method: "import" });
    connections.requireReconnect(first.connectionId!, "refresh_rejected");
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("second") });
    connector.collectQueue.push(new ConnectorError("authentication_required", "usage says 401"));
    const attempt = await service.begin({
      provider: "codex",
      method: "import",
      connectionId: first.connectionId!,
    });
    expect(attempt.state).toBe("failed");
    const kept = connections.get(first.connectionId!)!;
    expect(kept.state).toBe("reconnect_required");
    expect(kept.reconnectReason).toBe("token_rejected");
    expect(credentials.get(first.connectionId!)).toBeNull();
  });

  test("an imported credential whose access token has expired is refreshed before its identity is read", async () => {
    const { service, connector, credentials, advance } = setup();
    advance(credentialFixture().expiresAt! - 1_700_000_000_000 - 60_000);
    const used: unknown[] = [];
    connector.collect = (credential?: { secret: unknown }) => {
      connector.calls.push("collect");
      used.push(credential?.secret);
      return Promise.resolve(okCollect());
    };
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture() });
    const attempt = await service.begin({ provider: "codex", method: "import" });
    expect(attempt.state).toBe("succeeded");
    expect(connector.calls).toEqual([
      "begin:import",
      "refresh",
      "identity",
      "capabilities",
      "collect",
    ]);
    expect(used).toEqual([credentialFixture("refreshed").secret]);
    expect(credentials.get(attempt.connectionId!)?.secret).toEqual(
      credentialFixture("refreshed").secret,
    );
  });

  test("a credential far from expiry is not refreshed", async () => {
    const { service, connector } = setup();
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture() });
    await service.begin({ provider: "codex", method: "import" });
    expect(connector.calls).not.toContain("refresh");
  });

  test("after a rotation a passing identity failure is retried once; a second one fails the attempt", async () => {
    const { service, connector, connections, advance } = setup();
    advance(pastExpiry);
    const answers = [unavailable(), null, unavailable(), unavailable()];
    const identity = connector.identity.bind(connector);
    connector.identity = () => {
      const failure = answers.shift();
      return failure ? Promise.reject(failure) : identity();
    };
    const paste = () => {
      connector.beginQueue.push({ status: "credentials", credential: credentialFixture() });
      return service.begin({ provider: "codex", method: "import" });
    };
    expect((await paste()).state).toBe("succeeded");
    const [first] = connections.list();
    connections.delete(first!.id);
    expect((await paste()).state).toBe("failed");
    expect(answers).toHaveLength(0);
    expect(connections.list()).toHaveLength(0);
  });

  test("a refresh that cannot run still connects while the access token works, and is due again", async () => {
    const { service, connector, credentials, advance } = setup();
    advance(pastExpiry - 60_001);
    connector.refreshQueue.push(unavailable());
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture() });
    const attempt = await service.begin({ provider: "codex", method: "import" });
    expect(attempt.state).toBe("succeeded");
    expect(credentials.get(attempt.connectionId!)).toMatchObject({
      secret: credentialFixture().secret,
      refreshState: "refresh_due",
    });
  });
});

/** One millisecond after the fixture credential's access token stops working. */
const pastExpiry = credentialFixture().expiresAt! - 1_700_000_000_000 + 1;
const unavailable = () => new ConnectorError("provider_unavailable", "503");
const refused = () => new ConnectorError("authentication_required", "usage says 401");

/** An account that works with the "good" credential, and `paste`, a plain Connect to the same account. */
async function linked(options: Parameters<typeof setup>[0] = {}) {
  const ctx = setup(options);
  const paste = (access: string, connectionId?: string) => {
    ctx.connector.beginQueue.push({ status: "credentials", credential: credentialFixture(access) });
    return ctx.service.begin({
      provider: "codex",
      method: "import",
      ...(connectionId ? { connectionId } : {}),
    });
  };
  const id = (await paste("good")).connectionId!;
  return { ...ctx, paste, id };
}

describe("New credentials for an account that already works", () => {
  test("refused ones leave the credential, the state and the run history as they were", async () => {
    const { connector, connections, credentials, snapshots, paste, id } = await linked();
    connections.markSuccess(id, new Date(1_700_000_000_000), "partial");
    const before = connections.get(id)!;
    const run = snapshots.latestRun(id);
    connector.identityResult = { ...identityOf("acct-1"), label: "Stale" };
    connector.collectQueue.push(refused());
    const attempt = await paste("stale");
    expect(attempt.state).toBe("failed");
    expect(attempt.error).toContain("authentication_required");
    expect(connections.get(id)).toEqual(before);
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("good").secret);
    expect(snapshots.latestRun(id)).toEqual(run);
  });

  test("refused ones leave a paused account paused, also when the owner paused it meanwhile", async () => {
    const { connector, connections, paste, id } = await linked();
    connections.setPaused(id, true);
    connector.collectQueue.push(refused());
    await paste("stale");
    expect(connections.get(id)?.state).toBe("paused");

    connections.setPaused(id, false);
    connector.collect = () => {
      connections.setPaused(id, true);
      return Promise.reject(refused());
    };
    await paste("stale");
    expect(connections.get(id)?.state).toBe("paused");
  });

  test("expired ones change nothing when the token endpoint is down or refuses them", async () => {
    const { connector, connections, credentials, advance, paste, id } = await linked();
    const before = connections.get(id);
    advance(pastExpiry);
    connector.calls.length = 0;
    connector.refreshQueue.push(unavailable(), {
      status: "rejected",
      error: { category: "authentication_required", class: "definitive", message: "spent" },
    });
    expect((await paste("stale")).error).toContain("provider_unavailable");
    expect((await paste("stale")).error).toContain("authentication_required");
    expect(connector.calls).not.toContain("identity");
    expect(connections.get(id)).toEqual(before);
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("good").secret);
  });

  test("refused ones count as a lost sign-in when the stored credential cannot be read", async () => {
    const { db, connector, connections, credentials, paste, id } = await linked();
    const otherKey = createKeyring({ 1: parseKeyHex(generateKeyHex()) });
    new CredentialStore(db, otherKey).put(id, credentialFixture());
    connector.collectQueue.push(refused());
    await paste("stale");
    expect(connections.get(id)?.state).toBe("reconnect_required");
    expect(credentials.get(id)).toBeNull();
  });

  test("a file of another account is refused before its refresh token is spent", async () => {
    const { connector, advance, paste, id } = await linked();
    advance(pastExpiry);
    connector.calls.length = 0;
    connector.identityResult = identityOf("acct-2");
    expect((await paste("other", id)).error).toContain("identity_mismatch");
    expect(connector.calls).toEqual(["begin:import", "identity"]);
  });

  test("the stored file imported again leaves the rotated credential when the check then fails", async () => {
    const { connector, credentials, advance, paste, id } = await linked();
    advance(pastExpiry);
    connector.collectQueue.push(refused());
    expect((await paste("good")).state).toBe("failed");
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("refreshed").secret);
    connector.refreshQueue.push({ status: "refreshed", credential: credentialFixture("third") });
    connector.identityResult = unavailable();
    expect((await paste("refreshed")).state).toBe("failed");
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("third").secret);
  });

  test("a first read that gets a 429 keeps the age of the last reading", async () => {
    const { connector, connections, credentials, advance, paste, id } = await linked();
    const lastSuccessAt = connections.get(id)?.lastSuccessAt;
    connections.requireReconnect(id, "token_rejected");
    advance(60_000);
    connector.collectQueue.push(new ConnectorError("rate_limited", "429", 1000));
    expect((await paste("new", id)).state).toBe("succeeded");
    expect(connections.get(id)).toMatchObject({
      state: "partial",
      reconnectReason: null,
      lastSuccessAt,
    });
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("new").secret);
  });

  test("the lease is held from before the first write until the check ends", async () => {
    const { connector, credentials, leases, paste, id } = await linked();
    const holders: (string | null)[] = [];
    connector.collect = () => {
      holders.push(leases.holderOf(id));
      return Promise.resolve(okCollect());
    };
    const attempt = await paste("new");
    expect(holders).toEqual([`connect:${attempt.id}`]);
    expect(leases.holderOf(id)).toBeNull();
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("new").secret);
  });

  test("a running collection is waited for; one that does not end fails the attempt untouched", async () => {
    const { credentials, leases, paste, id } = await linked({ leaseWaitMs: 500 });
    leases.acquire(id, "collect:1", 120_000);
    const busy = await paste("new");
    expect(busy.state).toBe("failed");
    expect(busy.error).toContain("try again");
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("good").secret);
    expect(leases.holderOf(id)).toBe("collect:1");

    const waiting = paste("new");
    await Bun.sleep(50);
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("good").secret);
    leases.release(id, "collect:1");
    expect((await waiting).state).toBe("succeeded");
    expect(credentials.get(id)?.secret).toEqual(credentialFixture("new").secret);
  });
});

function identityOf(
  providerAccountId: string,
  assurance: Identity["assurance"] = "strong",
): Identity {
  return { providerAccountId, workspaceId: null, label: "Fake", assurance };
}

/** A disconnected account known only by the fingerprint of its key. */
async function keyed() {
  const ctx = setup();
  const paste = (identity: Identity, connectionId?: string) => {
    ctx.connector.identityResult = identity;
    ctx.connector.beginQueue.push({ status: "credentials", credential: credentialFixture() });
    return ctx.service.begin({
      provider: "codex",
      method: "import",
      ...(connectionId ? { connectionId } : {}),
    });
  };
  const id = (await paste(identityOf("api-key:old", "weak"))).connectionId!;
  ctx.connections.requireReconnect(id, "token_rejected");
  return { ...ctx, paste, id };
}

describe("Reconnect with a new key", () => {
  test("moves the chosen connection to the new key", async () => {
    const { connections, paste, id } = await keyed();
    expect((await paste(identityOf("api-key:new", "weak"), id)).state).toBe("succeeded");
    expect(connections.list()).toHaveLength(1);
    expect(connections.get(id)).toMatchObject({ providerAccountId: "api-key:new", state: "ready" });
  });

  test("is refused when another connection has that key, or the identity is not a key's", async () => {
    const { connections, paste, id } = await keyed();
    await paste(identityOf("api-key:other", "weak"));
    for (const identity of [
      identityOf("api-key:other", "weak"),
      identityOf("api-key:new", "strong"),
      identityOf("acct-9", "weak"),
    ]) {
      // eslint-disable-next-line no-await-in-loop -- one attempt at a time on the same connection
      expect((await paste(identity, id)).error).toContain("identity_mismatch");
    }
    expect(connections.get(id)).toMatchObject({
      providerAccountId: "api-key:old",
      state: "reconnect_required",
    });
  });
});

const legacy: Identity = {
  providerAccountId: "ws-1",
  workspaceId: null,
  label: "Old",
  assurance: "strong",
};
const member = (id: string, workspaceId = "ws-1"): Identity => ({
  providerAccountId: id,
  workspaceId,
  label: `${id} (team)`,
  assurance: "strong",
});

/** A legacy row with no credential: the startup upgrade had nothing to re-key it from. */
function legacySetup() {
  const ctx = setup();
  Object.assign(ctx.connector, {
    // Same rule as Codex: a workspace-only key moves to the identity this credential reads.
    upgradeIdentity: (_credential: unknown, stored: Identity) => {
      const current = ctx.connector.identityResult;
      if (stored.workspaceId !== null || current instanceof Error) return null;
      return current.workspaceId === stored.providerAccountId ? current : null;
    },
  });
  const row = ctx.connections.create({
    provider: "codex",
    identity: legacy,
    scope: "individual",
    authMethod: "import",
    interface: "private",
    connectorVersion: "fake-1",
  });
  ctx.connections.requireReconnect(row.id, "token_rejected");
  return { ...ctx, row };
}

describe("Reconnect of a connection under an older identity key", () => {
  test("re-keys the connection in place and succeeds, keeping its id", async () => {
    const { service, connector, connections, credentials, row } = legacySetup();
    connector.identityResult = member("user-a");
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("new") });
    const attempt = await service.begin({
      provider: "codex",
      method: "import",
      connectionId: row.id,
    });
    expect(attempt.state).toBe("succeeded");
    expect(attempt.connectionId).toBe(row.id);
    const after = connections.get(row.id)!;
    expect([after.providerAccountId, after.workspaceId, after.state]).toEqual([
      "user-a",
      "ws-1",
      "ready",
    ]);
    expect(credentials.get(row.id)?.secret).toEqual(credentialFixture("new").secret);
    expect(connections.list()).toHaveLength(1);
  });

  test("fails as identity_mismatch when another connection already holds the new key", async () => {
    const { service, connector, connections, row } = legacySetup();
    connector.identityResult = member("user-a");
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("a") });
    const own = await service.begin({ provider: "codex", method: "import" });
    expect(own.connectionId).not.toBe(row.id);
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("again") });
    const attempt = await service.begin({
      provider: "codex",
      method: "import",
      connectionId: row.id,
    });
    expect(attempt.state).toBe("failed");
    expect(attempt.error).toContain("identity_mismatch");
    expect([
      connections.get(row.id)!.providerAccountId,
      connections.get(row.id)!.workspaceId,
    ]).toEqual(["ws-1", null]);
  });

  test("fails as identity_mismatch when the new sign-in belongs to another workspace", async () => {
    const { service, connector, connections, row } = legacySetup();
    connector.identityResult = member("user-a", "ws-2");
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("other") });
    const attempt = await service.begin({
      provider: "codex",
      method: "import",
      connectionId: row.id,
    });
    expect(attempt.state).toBe("failed");
    expect(attempt.error).toContain("identity_mismatch");
    expect(connections.get(row.id)!.workspaceId).toBeNull();
  });

  test("a plain Connect never takes over the legacy connection", async () => {
    const { service, connector, connections, row } = legacySetup();
    connector.identityResult = member("user-b");
    connector.beginQueue.push({ status: "credentials", credential: credentialFixture("b") });
    const attempt = await service.begin({ provider: "codex", method: "import" });
    expect(attempt.state).toBe("succeeded");
    expect(attempt.connectionId).not.toBe(row.id);
    expect(connections.get(row.id)!.providerAccountId).toBe("ws-1");
    expect(connections.list()).toHaveLength(2);
  });
});
