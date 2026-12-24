import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadConfig } from "@headroom/core";

import { createApp } from "./app.ts";
import { type AppContext, bootstrap } from "./bootstrap.ts";
import { jsonPost, owner, signedIn, url } from "./test-helpers.ts";

const newPassword = "a new long password";
const entry = join(import.meta.dir, "index.ts");
/** Each test starts the command as its own process, which is slow on a busy machine. */
const slowTest = 60_000;
let root: string;
/** Stays open for the whole file, as a running server would. */
let ctx: AppContext;
let app: ReturnType<typeof createApp>;

const envFor = (name: string) => ({
  HEADROOM_DATA_DIR: join(root, name, "data"),
  HEADROOM_MASTER_KEY_FILE: join(root, name, "key"),
  HEADROOM_AUTH_SECRET_FILE: join(root, name, "auth"),
});

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "headroom-reset-"));
  ctx = bootstrap({ config: loadConfig(envFor("owned")), rateLimit: false, telemetryKey: "" });
  app = createApp(ctx);
});
afterAll(() => {
  ctx.sqlite.close();
  rmSync(root, { recursive: true, force: true });
});

async function resetPiped(name: string, input: string) {
  const child = Bun.spawn([process.execPath, entry, "reset-password"], {
    env: { ...process.env, ...envFor(name) },
    stdin: new Blob([input]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    child.stdout.text(),
    child.stderr.text(),
    child.exited,
  ]);
  return { stdout, stderr, code };
}

/** Type at a pseudo-terminal: one answer for each password prompt. */
async function resetTyped(name: string, answers: readonly string[]) {
  const pending = [...answers];
  let screen = "";
  const child = Bun.spawn([process.execPath, entry, "reset-password"], {
    env: { ...process.env, ...envFor(name) },
    terminal: {
      data(terminal, chunk) {
        screen += new TextDecoder().decode(chunk);
        const prompts = screen.match(/password: /gi)?.length ?? 0;
        if (prompts > answers.length - pending.length && pending.length > 0) {
          terminal.write(`${pending.shift()}\r`);
        }
      },
    },
  });
  return { code: await child.exited, screen };
}

const signInStatus = async (password: string) =>
  (
    await app.request(
      url(ctx, "/api/auth/sign-in/username"),
      jsonPost(ctx, { username: owner.username, password }),
    )
  ).status;

test(
  "fails and creates nothing when no owner exists",
  async () => {
    const result = await resetPiped("empty", newPassword);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("no owner account");
    expect(existsSync(join(root, "empty"))).toBe(false);
  },
  slowTest,
);

test(
  "resets the password beside a running server and ends every session",
  async () => {
    const cookie = await signedIn(ctx, app);

    const short = await resetPiped("owned", "short\n");
    expect(short.code).toBe(1);
    expect(short.stderr).toContain("12 to 128 characters");
    expect((await resetPiped("owned", "x".repeat(129))).code).toBe(1);
    expect((await app.request(url(ctx, "/api/me"), { headers: { cookie } })).status).toBe(200);

    const reset = await resetPiped("owned", `${newPassword}\n`);
    expect(reset.code).toBe(0);
    expect(reset.stdout.trim().split("\n")).toHaveLength(1);
    expect(reset.stdout).toContain(owner.username);
    expect(reset.stdout + reset.stderr).not.toContain(newPassword);
    expect((await app.request(url(ctx, "/api/me"), { headers: { cookie } })).status).toBe(401);
    expect(await signInStatus(owner.password)).toBe(401);
    expect(await signInStatus(newPassword)).toBe(200);
  },
  slowTest,
);

test(
  "a terminal asks twice and never shows the password",
  async () => {
    const typed = "typed at the terminal";
    const mismatch = await resetTyped("owned", [typed, "something else entirely"]);
    expect(mismatch.code).toBe(1);
    expect(mismatch.screen).toContain("do not match");
    expect(await signInStatus(typed)).toBe(401);

    const cancelled = await resetTyped("owned", ["half a pass\x03"]);
    expect(cancelled.code).toBe(1);
    expect(cancelled.screen).toContain("cancelled");

    const reset = await resetTyped("owned", [typed, typed]);
    expect(reset.code).toBe(0);
    expect(reset.screen).not.toContain(typed);
    expect(await signInStatus(typed)).toBe(200);
  },
  slowTest,
);
