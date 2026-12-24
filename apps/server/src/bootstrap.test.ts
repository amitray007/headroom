import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createCodexConnector, credentialFromAuthFile } from "@headroom/connector-codex";
import { CredentialStore, crypto, loadConfig, openDatabase, ownerExists } from "@headroom/core";
import { credentialFixture } from "@headroom/core/testing";

import { describeDatabase } from "./app.ts";
import { bootstrap, loadOrCreateSecretFile, planTier } from "./bootstrap.ts";

function base64Json(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** An unsigned JWT; Headroom only decodes the claims. */
function unsignedJwt(payload: Record<string, unknown>): string {
  return `${base64Json({ alg: "none" })}.${base64Json(payload)}.sig`;
}

/** Only the Codex connector, as the server builds it. */
function codexOnly(runner: Parameters<typeof createCodexConnector>[0]["runner"]) {
  return [createCodexConnector({ runner })];
}

describe("bootstrap", () => {
  test("creates a 0600 secret file once and reuses it", () => {
    const dir = mkdtempSync(join(tmpdir(), "headroom-"));
    try {
      const path = join(dir, "keys", "headroom.key");
      const messages: string[] = [];
      const first = loadOrCreateSecretFile(
        path,
        () => "a".repeat(64),
        (_l, m) => messages.push(m),
        "master key",
      );
      expect(statSync(path).mode & 0o777).toBe(0o600);
      expect(readFileSync(path, "utf8").trim()).toBe(first);
      expect(messages[0]).toContain("master key");
      expect(
        loadOrCreateSecretFile(
          path,
          () => "b".repeat(64),
          () => undefined,
          "master key",
        ),
      ).toBe(first);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("opens the database under the data dir, creates both secrets, applies migrations", () => {
    const dir = mkdtempSync(join(tmpdir(), "headroom-"));
    try {
      const ctx = bootstrap({
        config: loadConfig({
          HEADROOM_DATA_DIR: join(dir, "data"),
          HEADROOM_MASTER_KEY_FILE: join(dir, "key"),
          HEADROOM_AUTH_SECRET_FILE: join(dir, "auth"),
        }),
      });
      expect(describeDatabase(ctx).migrations).toEqual([
        "0000_init",
        "0001_names_and_settings",
        "0002_display_order",
        "0003_notification_delivery",
        "0004_wallet",
        "0005_single_owner",
        "0006_automations",
        "0007_expiry_reset",
        "0008_api_tokens",
        "0009_notice_reads",
        "0010_snapshot_run_index",
      ]);
      expect(statSync(join(dir, "data", "headroom.db")).isFile()).toBe(true);
      expect(statSync(join(dir, "auth")).mode & 0o777).toBe(0o600);
      expect(ownerExists(ctx.db)).toBe(false);
      expect(ctx.trustedOrigins).toEqual(["http://localhost:4323"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("refuses to create a new master key when the database holds credentials", () => {
    const dir = mkdtempSync(join(tmpdir(), "headroom-"));
    try {
      const config = loadConfig({
        HEADROOM_DATA_DIR: join(dir, "data"),
        HEADROOM_MASTER_KEY_FILE: join(dir, "key"),
        HEADROOM_AUTH_SECRET_FILE: join(dir, "auth"),
      });
      const first = bootstrap({ config });
      // A fresh database with no sealed data may still create its key on first start.
      const connection = first.connections.create({
        provider: "codex",
        identity: { providerAccountId: "a", workspaceId: null, label: "A", assurance: "strong" },
        scope: "individual",
        authMethod: "import",
        interface: "private",
        connectorVersion: "fake-1",
      });
      first.credentials.put(connection.id, credentialFixture());
      first.sqlite.close();
      unlinkSync(join(dir, "key"));
      expect(() => bootstrap({ config })).toThrow(/HEADROOM_MASTER_KEY_FILE/);
      expect(() => bootstrap({ config })).toThrow(join(dir, "key"));
      writeFileSync(join(dir, "key"), "\n");
      expect(() => bootstrap({ config })).toThrow(/HEADROOM_MASTER_KEY_FILE/);
      expect(readFileSync(join(dir, "key"), "utf8")).toBe("\n");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("treats an empty or blank secret file as missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "headroom-"));
    try {
      const config = loadConfig({
        HEADROOM_DATA_DIR: join(dir, "data"),
        HEADROOM_MASTER_KEY_FILE: join(dir, "key"),
        HEADROOM_AUTH_SECRET_FILE: join(dir, "auth"),
      });
      writeFileSync(join(dir, "key"), "", { mode: 0o644 });
      writeFileSync(join(dir, "auth"), " \n", { mode: 0o644 });
      bootstrap({ config }).sqlite.close();
      for (const name of ["key", "auth"]) {
        expect(readFileSync(join(dir, name), "utf8")).toMatch(/^[0-9a-f]{64}\n$/);
        expect(statSync(join(dir, name)).mode & 0o777).toBe(0o600);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("refuses to start when the key opens none of the sealed data, and starts when it opens some", () => {
    const dir = mkdtempSync(join(tmpdir(), "headroom-"));
    try {
      const config = loadConfig({
        HEADROOM_DATA_DIR: join(dir, "data"),
        HEADROOM_MASTER_KEY_FILE: join(dir, "key"),
        HEADROOM_AUTH_SECRET_FILE: join(dir, "auth"),
      });
      const first = bootstrap({ config });
      const link = (providerAccountId: string) =>
        first.connections.create({
          provider: "codex",
          identity: { providerAccountId, workspaceId: null, label: "A", assurance: "strong" },
          scope: "individual",
          authMethod: "import",
          interface: "private",
          connectorVersion: "fake-1",
        }).id;
      const [healthy, damaged] = [link("a"), link("b")];
      const otherKey = crypto.createKeyring({ 1: crypto.parseKeyHex(crypto.generateKeyHex()) });
      new CredentialStore(first.db, otherKey).put(damaged, credentialFixture());
      first.sqlite.close();

      expect(() => bootstrap({ config })).toThrow(/HEADROOM_MASTER_KEY_FILE/);
      expect(() => bootstrap({ config })).toThrow(join(dir, "key"));

      const { db, sqlite } = openDatabase({ path: join(dir, "data", "headroom.db") });
      const key = crypto.parseKeyHex(readFileSync(join(dir, "key"), "utf8"));
      new CredentialStore(db, crypto.createKeyring({ 1: key })).put(healthy, credentialFixture());
      sqlite.close();
      const second = bootstrap({ config });
      expect(second.credentials.get(healthy)?.secret).toEqual(credentialFixture().secret);
      second.sqlite.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("fails a sign-in the previous process was still checking, and leaves a waiting one alone", () => {
    const dir = mkdtempSync(join(tmpdir(), "headroom-"));
    try {
      const config = loadConfig({
        HEADROOM_DATA_DIR: join(dir, "data"),
        HEADROOM_MASTER_KEY_FILE: join(dir, "key"),
        HEADROOM_AUTH_SECRET_FILE: join(dir, "auth"),
      });
      const first = bootstrap({ config });
      const start = () =>
        first.attempts.create({ provider: "codex", method: "import", ttlMs: 60_000 }).id;
      const [checking, waiting] = [start(), start()];
      first.attempts.transition(checking, "validating");
      first.sqlite.close();
      const second = bootstrap({ config });
      expect(second.attempts.get(checking)?.state).toBe("failed");
      expect(second.attempts.get(checking)?.sanitizedError).toContain("restarted");
      expect(second.attempts.get(waiting)?.state).toBe("created");
      second.sqlite.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("closes sync runs and leases left open by a previous process", () => {
    const dir = mkdtempSync(join(tmpdir(), "headroom-"));
    try {
      const config = loadConfig({
        HEADROOM_DATA_DIR: join(dir, "data"),
        HEADROOM_MASTER_KEY_FILE: join(dir, "key"),
        HEADROOM_AUTH_SECRET_FILE: join(dir, "auth"),
      });
      const first = bootstrap({ config });
      const connection = first.connections.create({
        provider: "codex",
        identity: { providerAccountId: "a", workspaceId: null, label: "A", assurance: "strong" },
        scope: "individual",
        authMethod: "import",
        interface: "private",
        connectorVersion: "fake-1",
      });
      const run = first.snapshots.startRun(connection.id);
      first.leases.acquire(connection.id, "collect:1", 60_000);
      first.sqlite.close();
      const second = bootstrap({ config });
      const closed = second.snapshots.latestRun(connection.id);
      expect(closed?.id).toBe(run.id);
      expect(closed?.outcome).toBe("interrupted");
      expect(closed?.finishedAt).not.toBeNull();
      expect(second.leases.holderOf(connection.id)).toBeNull();
      second.sqlite.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("re-keys a 0.1.8 Codex connection at startup, before anything else reads it", () => {
    const dir = mkdtempSync(join(tmpdir(), "headroom-"));
    try {
      const config = loadConfig({
        HEADROOM_DATA_DIR: join(dir, "data"),
        HEADROOM_MASTER_KEY_FILE: join(dir, "key"),
        HEADROOM_AUTH_SECRET_FILE: join(dir, "auth"),
      });
      const first = bootstrap({ config, connectors: codexOnly });
      // As 0.1.8 stored it: the ChatGPT account id, which is the workspace, was the whole key.
      const old = first.connections.create({
        provider: "codex",
        identity: { providerAccountId: "ws-1", workspaceId: null, label: "A", assurance: "strong" },
        scope: "individual",
        authMethod: "import",
        interface: "private",
        connectorVersion: "0.1.0",
      });
      first.credentials.put(
        old.id,
        credentialFromAuthFile(
          JSON.stringify({
            tokens: {
              id_token: unsignedJwt({
                exp: 1_700_003_600,
                "https://api.openai.com/auth": {
                  chatgpt_account_id: "ws-1",
                  chatgpt_user_id: "user-a",
                },
              }),
              access_token: unsignedJwt({ exp: 1_700_003_600 }),
              refresh_token: "refresh-synthetic",
              account_id: "ws-1",
            },
          }),
        ),
      );
      first.sqlite.close();

      const second = bootstrap({ config, connectors: codexOnly });
      const row = second.connections.get(old.id)!;
      expect([row.id, row.providerAccountId, row.workspaceId]).toEqual([old.id, "user-a", "ws-1"]);
      expect(second.connections.list()).toHaveLength(1);
      second.sqlite.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("plan tier", () => {
  test("keeps only known tier words and multipliers", () => {
    expect(planTier("claude", "amy@example.com (Max 20x)")).toBe("max_20x");
    expect(planTier("codex", "amy@example.com (Pro)")).toBe("pro");
    expect(planTier("cursor", "amy@example.com (Acme Corp Teams)")).toBe("teams");
    expect(planTier("cursor", "amy@example.com (Acme Corp)")).toBe("other");
    expect(planTier("codex", "amy@example.com")).toBe("none");
  });
});
