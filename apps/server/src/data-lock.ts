import { Database, SQLiteError } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/** Long enough for a restart to outlast the old process, short enough to report a real clash. */
const waitMs = 5_000;

/**
 * Hold the data folder for this process, so a second server cannot refresh the same tokens.
 * The lock lives in its own SQLite file: the system drops it when the process ends, even after a
 * crash, and `headroom.db` stays open to local commands. Keep the handle; closing it frees the folder.
 */
export function lockDataDir(dataDir: string): Database {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const lock = new Database(join(dataDir, "headroom.lock"), { create: true });
  try {
    lock.run(`PRAGMA busy_timeout = ${waitMs}`);
    lock.run("BEGIN EXCLUSIVE");
    return lock;
  } catch (error) {
    lock.close();
    if (!(error instanceof SQLiteError && error.code === "SQLITE_BUSY")) throw error;
    throw new Error(
      `another Headroom server already uses ${dataDir}; stop it, or set HEADROOM_DATA_DIR to another folder`,
      { cause: error },
    );
  }
}
