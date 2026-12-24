import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

import {
  baseUrl,
  type Config,
  createAuth,
  crypto,
  findOwner,
  openDatabase,
  resetOwnerPassword,
} from "@headroom/core";

import { databaseFile } from "./bootstrap.ts";

/**
 * Set a new owner password straight in the database, beside a running server. Skips `bootstrap`:
 * that closes sync runs and clears sign-in folders the running server still uses.
 */
export async function resetPassword(
  config: Config,
  readPassword: () => Promise<string>,
): Promise<string> {
  const path = databaseFile(config.dataDir);
  if (!existsSync(path)) throw noOwner(config.dataDir);
  const { db, sqlite } = openDatabase({ path });
  try {
    const owner = findOwner(db);
    if (!owner) throw noOwner(config.dataDir);
    const auth = createAuth({
      db,
      // Signs nothing here: a reset only stores a hash and deletes sessions.
      secret: crypto.generateKeyHex(),
      baseUrl: baseUrl(config),
      trustedOrigins: [],
    });
    await resetOwnerPassword(auth, owner.id, await readPassword());
    return `Password reset for ${owner.username ?? "the owner"}. Every browser is signed out.`;
  } finally {
    sqlite.close();
  }
}

function noOwner(dataDir: string): Error {
  return new Error(
    `no owner account in ${dataDir}; open Headroom to create one, or set HEADROOM_DATA_DIR to the server's data folder`,
  );
}

/** Ask twice at a terminal without echo, or take the first line of piped input. */
export async function readNewPassword(): Promise<string> {
  if (!process.stdin.isTTY) return (await Bun.stdin.text()).split(/\r?\n/, 1)[0] ?? "";
  return askTwiceHidden();
}

async function askTwiceHidden(): Promise<string> {
  // An open readline turns the terminal's own echo off and echoes to its output, which goes nowhere.
  const output = new Writable({ write: (_chunk, _encoding, done) => done() });
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  const cancelled = new Promise<never>((_resolve, reject) => {
    terminal.once("close", () => reject(new Error("cancelled; the password did not change")));
  });
  const ask = async (prompt: string) => {
    process.stderr.write(prompt);
    const answer = await Promise.race([terminal.question(""), cancelled]);
    process.stderr.write("\n");
    return answer;
  };
  try {
    const password = await ask("New password: ");
    if ((await ask("Repeat the new password: ")) !== password) {
      throw new Error("the passwords do not match");
    }
    return password;
  } finally {
    terminal.close();
  }
}
