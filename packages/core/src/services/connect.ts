import { z } from "zod";

import type {
  ClassifiedError,
  ConnectProgress,
  Connector,
  Identity,
  NextStepPayload,
  SubmitInput,
} from "../connector.ts";
import type { MethodAvailability, RefreshResult } from "../connector.ts";
import { classified, classifyUnknown, nextStepPayloadSchema } from "../connector.ts";
import type { CredentialRecord, CredentialStore, StoredCredential } from "../credentials.ts";
import {
  type AttemptState,
  type AuthMethod,
  type ConnectionScope,
  type Provider,
  type RefreshState,
  terminalAttemptStates,
} from "../enums.ts";
import type { LeaseStore } from "../leases.ts";
import {
  type AttemptRow,
  type AttemptStore,
  type ConnectionRow,
  type ConnectionStore,
  IdentityMismatchError,
} from "../lifecycle.ts";
import type { SnapshotStore } from "../snapshots.ts";
import { upgradeConnection } from "./identity-upgrade.ts";

/**
 * Drives a connector through an attempt: begin, submit input, poll, cancel, and the
 * validation that turns credentials into a ready or partial connection.
 * Mirrors the browser flow in docs/architecture/connections.md.
 */

export interface ConnectorRegistry {
  get(provider: Provider): Connector | undefined;
  list(): readonly Connector[];
}

/** Everything the browser may see about an attempt. Never a secret. */
export interface AttemptView {
  readonly id: string;
  readonly provider: Provider;
  readonly method: AuthMethod;
  readonly state: AttemptState;
  readonly nextStep: NextStepPayload | null;
  readonly error: string | null;
  readonly connectionId: string | null;
  readonly expiresAt: number;
  /** How long the browser should wait before polling again. */
  readonly pollAfterMs: number;
}

const privateEnvelopeSchema = z.object({
  connector: z.unknown(),
  nextPollAt: z.number().nullable(),
});
type PrivateEnvelope = z.infer<typeof privateEnvelopeSchema>;

export interface ConnectServiceOptions {
  readonly registry: ConnectorRegistry;
  readonly attempts: AttemptStore;
  readonly connections: ConnectionStore;
  readonly credentials: CredentialStore;
  readonly snapshots: SnapshotStore;
  readonly leases: LeaseStore;
  readonly attemptTtlMs?: number;
  /** Refresh an imported credential this long before it expires, before its first collection. */
  readonly refreshLeadMs?: number;
  /** How long to wait for a running collection or action before an attempt gives up. */
  readonly leaseWaitMs?: number;
  readonly now?: () => Date;
}

/** Refresh this long before a credential expires. Shared by collection and first validation. */
export const defaultRefreshLeadMs = 5 * 60 * 1000;

/** How long a connection's lease lasts. Shared by collection and first validation. */
export const defaultLeaseTtlMs = 2 * 60 * 1000;
const leasePollMs = 250;

/** Why the credentials were not accepted. Ends the attempt as failed; anything else thrown is a bug. */
class CheckFailedError extends Error {
  constructor(readonly reason: ClassifiedError) {
    super(reason.message);
    this.name = "CheckFailedError";
  }
}

/** The connection leases of one attempt, held until its validation ends. */
class HeldLease {
  private readonly held = new Set<string>();

  constructor(
    private readonly leases: LeaseStore,
    private readonly holder: string,
    private readonly waitMs: number,
  ) {}

  /** Take or extend the lease, waiting for whoever has it. An abandoned one expires within the wait. */
  async hold(connectionId: string): Promise<void> {
    let waited = 0;
    while (!this.leases.acquire(connectionId, this.holder, defaultLeaseTtlMs)) {
      if (waited >= this.waitMs) {
        throw new CheckFailedError(
          classified("provider_unavailable", "the account is busy; try again"),
        );
      }
      // eslint-disable-next-line no-await-in-loop -- polling for the lease
      await Bun.sleep(leasePollMs);
      waited += leasePollMs;
    }
    this.held.add(connectionId);
  }

  release(): void {
    for (const connectionId of this.held) this.leases.release(connectionId, this.holder);
  }
}

interface CheckedCredential {
  readonly credential: StoredCredential;
  readonly refreshState: RefreshState;
  readonly rotated: boolean;
}

interface WorkingSignIn {
  readonly connection: ConnectionRow;
  readonly credential: CredentialRecord;
}

interface ConnectTarget {
  readonly connectionId: string;
  /** Only a connection this attempt created is deleted when its first collection fails. */
  readonly created: boolean;
  readonly previous: WorkingSignIn | null;
}

export class ConnectService {
  private readonly attemptTtlMs: number;
  private readonly refreshLeadMs: number;
  private readonly leaseWaitMs: number;
  private readonly now: () => Date;

  constructor(private readonly deps: ConnectServiceOptions) {
    this.attemptTtlMs = deps.attemptTtlMs ?? 15 * 60 * 1000;
    this.refreshLeadMs = deps.refreshLeadMs ?? defaultRefreshLeadMs;
    this.leaseWaitMs = deps.leaseWaitMs ?? defaultLeaseTtlMs + 1000;
    this.now = deps.now ?? (() => new Date());
  }

  /** Connect a new account, or Reconnect an existing connection when `connectionId` is given. */
  async begin(input: {
    provider: Provider;
    method: AuthMethod;
    scope?: ConnectionScope;
    connectionId?: string;
  }): Promise<AttemptView> {
    const connector = this.requireConnector(input.provider);
    if (!connector.supportedMethods.includes(input.method)) {
      throw new UnsupportedMethodError(input.provider, input.method);
    }
    // Fail before the attempt exists: a missing CLI is not a sign-in failure.
    const availability = connector.methodAvailability?.(input.method);
    if (availability && !availability.available) throw new MethodUnavailableError(availability);
    let existingIdentity: Identity | undefined;
    if (input.connectionId) {
      const connection = this.deps.connections.get(input.connectionId);
      if (!connection || connection.provider !== input.provider)
        throw new Error("connection not found");
      existingIdentity = {
        providerAccountId: connection.providerAccountId,
        workspaceId: connection.workspaceId,
        label: connection.label,
        assurance: "strong",
      };
    }
    const attempt = this.deps.attempts.create({
      provider: input.provider,
      method: input.method,
      ttlMs: this.attemptTtlMs,
      ...(input.connectionId ? { connectionId: input.connectionId } : {}),
    });
    const progress = await this.safely(connector, () =>
      connector.beginConnect({
        attemptId: attempt.id,
        method: input.method,
        expiresAt: attempt.expiresAt.getTime(),
        ...(existingIdentity ? { existingIdentity } : {}),
      }),
    );
    await this.apply(attempt.id, connector, progress, input.scope ?? "individual");
    return this.view(attempt.id);
  }

  async submit(
    attemptId: string,
    input: SubmitInput,
    scope: ConnectionScope = "individual",
  ): Promise<AttemptView> {
    const attempt = this.requireLive(attemptId);
    if (attempt.state !== "awaiting_input") throw new InvalidAttemptStateError(attempt.state);
    const connector = this.requireConnector(attempt.provider);
    const envelope = this.envelope(attemptId);
    const progress = await this.safely(connector, () =>
      connector.submitInput(envelope.connector, input),
    );
    await this.apply(attemptId, connector, progress, scope);
    return this.view(attemptId);
  }

  /** Called on every browser poll; asks the connector only when its poll interval has elapsed. */
  async poll(attemptId: string, scope: ConnectionScope = "individual"): Promise<AttemptView> {
    const attempt = this.deps.attempts.get(attemptId);
    if (!attempt) throw new Error("attempt not found");
    if (!this.polls(attempt)) return this.view(attemptId);
    if (attempt.expiresAt.getTime() <= this.now().getTime()) {
      // The attempt is expired even if the connector's cleanup throws; the sweep at startup is the backstop.
      await this.expire(attemptId).catch(() => undefined);
      return this.view(attemptId);
    }
    const envelope = this.envelope(attemptId);
    if (envelope.nextPollAt !== null && envelope.nextPollAt > this.now().getTime())
      return this.view(attemptId);
    const connector = this.requireConnector(attempt.provider);
    const progress = await this.safely(connector, () => connector.pollConnect(envelope.connector));
    await this.apply(attemptId, connector, progress, scope);
    return this.view(attemptId);
  }

  /** Cancel an attempt. One already being checked is past cancelling: it returns unchanged and finishes. */
  async cancel(attemptId: string): Promise<AttemptView> {
    const attempt = this.requireLive(attemptId);
    if (attempt.state === "validating") return this.view(attemptId);
    const connector = this.requireConnector(attempt.provider);
    const envelope = this.envelope(attemptId);
    try {
      await connector.cancelConnect(envelope.connector);
    } finally {
      this.endIfWaiting(attemptId, "cancelled");
    }
    return this.view(attemptId);
  }

  /**
   * Expire an attempt past its deadline. The connector cleans up first, with the private state
   * read before the terminal transition wipes it: a CLI sign-in leaves a plaintext credentials
   * file in its attempt directory until the connector removes it.
   */
  async expire(attemptId: string): Promise<void> {
    const attempt = this.deps.attempts.get(attemptId);
    if (!attempt || !isWaiting(attempt)) return;
    try {
      const connector = this.deps.registry.get(attempt.provider);
      if (connector) await connector.cancelConnect(this.envelope(attemptId).connector);
    } finally {
      this.endIfWaiting(attemptId, "expired");
    }
  }

  /** A poll may have ended the attempt, or begun checking its credentials, while the cleanup ran. */
  private endIfWaiting(attemptId: string, to: "cancelled" | "expired"): void {
    const attempt = this.deps.attempts.get(attemptId);
    if (attempt && isWaiting(attempt)) this.deps.attempts.transition(attemptId, to);
  }

  view(attemptId: string): AttemptView {
    const attempt = this.deps.attempts.get(attemptId);
    if (!attempt) throw new Error("attempt not found");
    const live = this.polls(attempt);
    return {
      id: attempt.id,
      provider: attempt.provider,
      method: attempt.method,
      state: attempt.state,
      nextStep: parseNextStep(attempt.nextStepPayload),
      error: attempt.sanitizedError,
      connectionId: attempt.connectionId,
      expiresAt: attempt.expiresAt.getTime(),
      pollAfterMs: live ? 2000 : 0,
    };
  }

  /**
   * Whether the connector is asked for progress: always while the provider site is awaited,
   * and while input is awaited only when the connector's step asked to be polled meanwhile.
   */
  private polls(attempt: AttemptRow): boolean {
    if (attempt.state === "awaiting_user") return true;
    if (attempt.state !== "awaiting_input") return false;
    return this.envelope(attempt.id).nextPollAt !== null;
  }

  private async apply(
    attemptId: string,
    connector: Connector,
    progress: ConnectProgress,
    scope: ConnectionScope,
  ): Promise<void> {
    switch (progress.status) {
      case "next_step":
        this.deps.attempts.setNextStep(attemptId, progress.nextStep, {
          connector: progress.privateState,
          nextPollAt:
            progress.pollAfterMs === undefined ? null : this.now().getTime() + progress.pollAfterMs,
        } satisfies PrivateEnvelope);
        return;
      case "waiting":
        this.deps.attempts.setPrivateState(attemptId, {
          connector: progress.privateState,
          nextPollAt: this.now().getTime() + progress.pollAfterMs,
        } satisfies PrivateEnvelope);
        return;
      case "credentials":
        await this.validate(attemptId, connector, progress.credential, scope);
        return;
      case "error":
        this.fail(attemptId, progress.error);
        return;
    }
  }

  /**
   * Move the connection the owner chose to reconnect to the identity just read, where the strict
   * check would refuse the same account: a row the startup upgrade skipped still has its older key,
   * and a key-based identity changes with every new key.
   */
  private rekeyBeforeReconnect(
    connectionId: string,
    connector: Connector,
    credential: StoredCredential,
    identity: Identity,
  ): void {
    const { connections } = this.deps;
    const row = connections.get(connectionId);
    if (
      !row ||
      (row.providerAccountId === identity.providerAccountId &&
        row.workspaceId === identity.workspaceId)
    ) {
      return;
    }
    if (isKeyReplacement(row, identity)) {
      if (!connections.findByIdentity(row.provider, identity, row.scope))
        connections.rekey(row.id, identity);
      return;
    }
    try {
      upgradeConnection(connections, connector, row, credential);
    } catch {
      // Left unchanged: the identity check then fails as identity_mismatch.
    }
  }

  /** Check the credentials, then end the attempt: the connection exists or is updated, or nothing changed. */
  private async validate(
    attemptId: string,
    connector: Connector,
    credential: StoredCredential,
    scope: ConnectionScope,
  ): Promise<void> {
    const attempt = this.deps.attempts.transition(attemptId, "validating");
    const lease = new HeldLease(this.deps.leases, `connect:${attemptId}`, this.leaseWaitMs);
    try {
      const connectionId = await this.connect(attempt, connector, credential, scope, lease);
      // The attempt row keeps its connection id so the browser can navigate to the result.
      this.deps.attempts.bindConnection(attemptId, connectionId);
      this.deps.attempts.transition(attemptId, "succeeded");
    } catch (error) {
      const expected = error instanceof CheckFailedError;
      this.fail(attemptId, expected ? error.reason : safeClassify(connector, error));
      if (!expected) throw error;
    } finally {
      lease.release();
    }
  }

  /**
   * Refresh, identity, lease, storage and one read-only collection, in that order: nothing stored
   * changes before the credential proved whose it is. Returns the connection id.
   */
  private async connect(
    attempt: AttemptRow,
    connector: Connector,
    pasted: StoredCredential,
    scope: ConnectionScope,
    lease: HeldLease,
  ): Promise<string> {
    // Before the refresh: waiting later would leave a rotated token unstored for longer.
    const due = this.isDue(pasted);
    const known = attempt.connectionId ?? (due ? this.holderOf(attempt.provider, pasted) : null);
    if (known) await lease.hold(known);
    if (due && attempt.connectionId)
      await this.requireSameAccount(attempt.connectionId, connector, pasted);
    const shared = known !== null && this.holds(known, pasted);
    const checked = await this.refreshIfDue(connector, pasted);
    // The refresh also spent the token this connection works with, so it takes the new one whatever follows.
    if (shared && checked.rotated) this.deps.credentials.put(known, checked.credential, "fresh");
    const identity = await this.identify(connector, checked);
    const target = await this.claim(attempt, connector, checked.credential, identity, scope, lease);
    this.deps.credentials.put(target.connectionId, checked.credential, checked.refreshState);
    await this.firstCollection(connector, target, checked.credential, identity);
    return target.connectionId;
  }

  private holds(connectionId: string, credential: StoredCredential): boolean {
    const record = this.deps.credentials.read(connectionId);
    return typeof record === "object" && Bun.deepEquals(record.secret, credential.secret);
  }

  /** The connection that already works with exactly these credentials: the same file, imported again. */
  private holderOf(provider: Provider, credential: StoredCredential): string | null {
    const rows = this.deps.connections.list().filter((row) => row.provider === provider);
    return rows.find((row) => this.holds(row.id, credential))?.id ?? null;
  }

  /**
   * A refresh spends the pasted token, so a file of another account is refused before it. Most providers name the
   * account in the token itself; one that needs a live token throws here and is checked after the refresh.
   */
  private async requireSameAccount(
    connectionId: string,
    connector: Connector,
    credential: StoredCredential,
  ): Promise<void> {
    let identity: Identity;
    try {
      identity = await connector.identity(credential);
    } catch {
      return;
    }
    this.rekeyBeforeReconnect(connectionId, connector, credential, identity);
    const row = this.deps.connections.get(connectionId);
    if (
      row &&
      (row.providerAccountId !== identity.providerAccountId ||
        row.workspaceId !== identity.workspaceId)
    ) {
      const { message } = new IdentityMismatchError();
      throw new CheckFailedError(classified("identity_mismatch", message));
    }
  }

  private isDue({ expiresAt }: StoredCredential): boolean {
    return expiresAt !== null && expiresAt - this.refreshLeadMs <= this.now().getTime();
  }

  /** An imported file often holds an expired access token with a live refresh token. */
  private async refreshIfDue(
    connector: Connector,
    credential: StoredCredential,
  ): Promise<CheckedCredential> {
    if (!this.isDue(credential)) return { credential, refreshState: "fresh", rotated: false };
    const result = await refreshOnce(connector, credential);
    switch (result.status) {
      case "refreshed":
        return { credential: result.credential, refreshState: "fresh", rotated: true };
      case "not_refreshable":
        return { credential, refreshState: "not_refreshable", rotated: false };
      case "transient":
        if ((credential.expiresAt ?? Infinity) <= this.now().getTime())
          throw new CheckFailedError(result.error);
        return { credential, refreshState: "refresh_due", rotated: false };
      case "rejected":
        throw new CheckFailedError(result.error);
      default:
        return assertNever(result);
    }
  }

  /** A rotation spent the refresh token the owner pasted, so a passing failure is retried once. */
  private async identify(connector: Connector, checked: CheckedCredential): Promise<Identity> {
    const read = () => connector.identity(checked.credential);
    try {
      return await read().catch((error: unknown) => {
        if (checked.rotated && safeClassify(connector, error).class === "transient") return read();
        throw error;
      });
    } catch (error) {
      throw new CheckFailedError(safeClassify(connector, error));
    }
  }

  /** The connection these credentials belong to, created or marked reconnected, under its lease. */
  private async claim(
    attempt: AttemptRow,
    connector: Connector,
    credential: StoredCredential,
    identity: Identity,
    scope: ConnectionScope,
    lease: HeldLease,
  ): Promise<ConnectTarget> {
    const { connections } = this.deps;
    const existingId =
      attempt.connectionId ??
      connections.findByIdentity(attempt.provider, identity, scope)?.id ??
      null;
    if (existingId === null) {
      const { id } = connections.create({
        provider: attempt.provider,
        identity,
        scope,
        authMethod: attempt.method,
        interface: connector.interface,
        connectorVersion: connector.version,
      });
      await lease.hold(id);
      return { connectionId: id, created: true, previous: null };
    }
    // Also extends a lease held since before the refresh.
    await lease.hold(existingId);
    const previous = this.workingSignIn(existingId);
    if (attempt.connectionId)
      this.rekeyBeforeReconnect(existingId, connector, credential, identity);
    try {
      connections.reconnected(existingId, identity, attempt.method, connector.version);
    } catch (error) {
      if (!(error instanceof IdentityMismatchError)) throw error;
      throw new CheckFailedError(classified("identity_mismatch", error.message));
    }
    return { connectionId: existingId, created: false, previous };
  }

  /** The sign-in to fall back to, or null when the connection has none that works. */
  private workingSignIn(connectionId: string): WorkingSignIn | null {
    const connection = this.deps.connections.get(connectionId);
    if (!connection || connection.state === "reconnect_required") return null;
    const credential = this.deps.credentials.read(connectionId);
    if (credential === "missing" || credential === "unreadable") return null;
    return { connection, credential };
  }

  /** Capabilities and one collection with the new credentials. Only a definitive failure undoes the connect. */
  private async firstCollection(
    connector: Connector,
    target: ConnectTarget,
    credential: StoredCredential,
    identity: Identity,
  ): Promise<void> {
    const { connections, snapshots } = this.deps;
    const { connectionId } = target;
    const run = snapshots.startRun(connectionId);
    try {
      const capabilities = await connector.capabilities(credential, identity);
      snapshots.setCapabilities(connectionId, capabilities);
      const result = await connector.collect(credential, identity);
      snapshots.record(connectionId, run.id, result, connector.version);
      const partial =
        result.failures.length > 0 || result.metrics.some((m) => m.availability !== "available");
      connections.markSuccess(
        connectionId,
        new Date(result.observedAt),
        partial ? "partial" : "ready",
      );
      snapshots.finishRun(run.id, partial ? "partial" : "succeeded");
    } catch (error) {
      const reason = safeClassify(connector, error);
      if (reason.class === "definitive") {
        this.undo(target, run.id, reason);
        throw new CheckFailedError(reason);
      }
      // Identity worked and credentials are stored; no reading yet, so the last success stays as it was.
      snapshots.finishRun(run.id, outcomeFor(reason), reason);
      connections.markPartial(connectionId);
    }
  }

  /** The provider refused the new credentials: put back what the connection had before them. */
  private undo(target: ConnectTarget, runId: string, reason: ClassifiedError): void {
    const { connections, credentials, snapshots } = this.deps;
    const { connectionId, created, previous } = target;
    if (created) {
      connections.delete(connectionId);
      return;
    }
    if (previous) {
      const { connection, credential } = previous;
      credentials.put(connectionId, credential, credential.refreshState);
      connections.restore(connection);
      // Kept, it would count against the working credential as its first rejection.
      snapshots.discardRun(runId);
      return;
    }
    snapshots.finishRun(runId, outcomeFor(reason), reason);
    credentials.delete(connectionId);
    connections.requireReconnect(connectionId, "token_rejected");
  }

  private fail(attemptId: string, error: ClassifiedError): void {
    const attempt = this.deps.attempts.get(attemptId);
    // Deleting the connection of a Reconnect deletes its attempt too.
    if (!attempt) return;
    const to: AttemptState = error.category === "approval_expired" ? "expired" : "failed";
    this.deps.attempts.transition(attemptId, to, error);
  }

  private envelope(attemptId: string): PrivateEnvelope {
    const parsed = privateEnvelopeSchema.safeParse(this.deps.attempts.privateState(attemptId));
    return parsed.success ? parsed.data : { connector: null, nextPollAt: null };
  }

  private requireLive(attemptId: string): AttemptRow {
    const attempt = this.deps.attempts.get(attemptId);
    if (!attempt) throw new Error("attempt not found");
    if (["succeeded", "failed", "expired", "cancelled"].includes(attempt.state)) {
      throw new InvalidAttemptStateError(attempt.state);
    }
    return attempt;
  }

  private requireConnector(provider: Provider): Connector {
    const connector = this.deps.registry.get(provider);
    if (!connector) throw new ProviderDisabledError(provider);
    return connector;
  }

  /** Connector exceptions become classified errors instead of crashing the attempt. */
  private async safely(
    connector: Connector,
    fn: () => Promise<ConnectProgress>,
  ): Promise<ConnectProgress> {
    try {
      return await fn();
    } catch (error) {
      return { status: "error", error: safeClassify(connector, error) };
    }
  }
}

/** Whether the attempt still waits for the owner or the provider, so it can be cancelled or expire. */
function isWaiting(attempt: AttemptRow): boolean {
  return (
    attempt.state !== "validating" &&
    !(terminalAttemptStates as readonly AttemptState[]).includes(attempt.state)
  );
}

function parseNextStep(raw: unknown): NextStepPayload | null {
  const parsed = nextStepPayloadSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function assertNever(value: never): never {
  throw new Error(`unreachable: ${String(value)}`);
}

function safeClassify(connector: Connector, error: unknown): ClassifiedError {
  try {
    return connector.classify(error);
  } catch {
    return classifyUnknown(error);
  }
}

/** Whether both identities are fingerprints of a key, `<kind>:<fingerprint>`, of the same kind. */
function isKeyReplacement(row: ConnectionRow, identity: Identity): boolean {
  if (identity.assurance !== "weak" || row.workspaceId !== identity.workspaceId) return false;
  const [kind, fingerprint] = identity.providerAccountId.split(":", 2);
  return fingerprint !== undefined && row.providerAccountId.startsWith(`${kind}:`);
}

/** One refresh call. A throw counts as a transient failure. */
async function refreshOnce(
  connector: Connector,
  credential: StoredCredential,
): Promise<RefreshResult> {
  try {
    return await connector.refresh(credential);
  } catch (error) {
    return { status: "transient", error: safeClassify(connector, error) };
  }
}

/**
 * One refresh call and its persistence. A rotated credential is stored before anyone uses it,
 * and the stored refresh state follows the result.
 */
export async function refreshAndStore(
  credentials: CredentialStore,
  connectionId: string,
  connector: Connector,
  credential: StoredCredential,
): Promise<RefreshResult> {
  const result = await refreshOnce(connector, credential);
  switch (result.status) {
    case "refreshed":
      credentials.put(connectionId, result.credential, "fresh");
      break;
    case "not_refreshable":
      credentials.setRefreshState(connectionId, "not_refreshable");
      break;
    case "transient":
      credentials.setRefreshState(connectionId, "refresh_due");
      break;
    case "rejected":
      credentials.setRefreshState(connectionId, "refresh_failed");
      break;
    default:
      return assertNever(result);
  }
  return result;
}

export function outcomeFor(
  error: ClassifiedError,
): "rate_limited" | "provider_unavailable" | "authentication_failed" | "invalid_response" {
  switch (error.category) {
    case "rate_limited":
      return "rate_limited";
    case "authentication_required":
    case "identity_mismatch":
    case "approval_denied":
    case "approval_expired":
      return "authentication_failed";
    case "invalid_response":
    case "unsupported_metric":
    case "permission_denied":
    case "selection_required":
      return "invalid_response";
    case "provider_unavailable":
    case "internal_error":
      return "provider_unavailable";
    default:
      return assertNever(error.category);
  }
}

export class ProviderDisabledError extends Error {
  constructor(readonly provider: Provider) {
    super(`provider ${provider} is not enabled`);
    this.name = "ProviderDisabledError";
  }
}

export class UnsupportedMethodError extends Error {
  constructor(
    readonly provider: Provider,
    readonly method: string,
  ) {
    super(`provider ${provider} does not support method ${method}`);
    this.name = "UnsupportedMethodError";
  }
}

export class MethodUnavailableError extends Error {
  constructor(readonly availability: MethodAvailability) {
    super(
      availability.cli === null
        ? `method ${availability.method} is not available on this server`
        : `the ${availability.cli} CLI is not installed on the server`,
    );
    this.name = "MethodUnavailableError";
  }
}

export class InvalidAttemptStateError extends Error {
  constructor(readonly state: AttemptState) {
    super(`attempt is ${state}`);
    this.name = "InvalidAttemptStateError";
  }
}
