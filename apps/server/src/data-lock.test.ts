import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { lockDataDir } from "./data-lock.ts";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "headroom-lock-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("a second server on the same data folder stops with a clear message", async () => {
  const dataDir = join(root, "data");
  const lock = lockDataDir(dataDir);
  try {
    const child = Bun.spawn([process.execPath, join(import.meta.dir, "index.ts"), "start"], {
      env: {
        ...process.env,
        HEADROOM_DATA_DIR: dataDir,
        HEADROOM_MASTER_KEY_FILE: join(root, "key"),
        HEADROOM_AUTH_SECRET_FILE: join(root, "auth"),
        HEADROOM_TELEMETRY: "false",
      },
      stdin: "ignore",
      stdout: "ignore",
      stderr: "pipe",
      timeout: 40_000,
    });
    const [stderr, code] = await Promise.all([child.stderr.text(), child.exited]);
    expect(code).toBe(1);
    expect(stderr.trim()).toBe(
      `headroom: another Headroom server already uses ${dataDir}; stop it, or set HEADROOM_DATA_DIR to another folder`,
    );
    expect(existsSync(join(dataDir, "headroom.db"))).toBe(false);
    expect(existsSync(join(dataDir, "port"))).toBe(false);
  } finally {
    lock.close();
  }
}, 60_000);

test("closing the lock frees the folder", () => {
  lockDataDir(root).close();
  lockDataDir(root).close();
});
