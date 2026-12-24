import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const script = resolve(import.meta.dir, "mac-server-ready.sh");
const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A repository whose server is released as v1.2.3, then one commit per [subject, file]. */
function check(commits: [string, string][], tag = "v1.2.3") {
  const root = mkdtempSync(join(tmpdir(), "headroom-mac-server-"));
  folders.push(root);
  const git = (...args: string[]) => {
    const result = Bun.spawnSync(
      ["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false"]
        .concat(["-c", "tag.gpgsign=false", "-c", "core.hooksPath=/dev/null"])
        .concat(args),
      { cwd: root, stderr: "pipe" },
    );
    if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  };
  const commit = (subject: string, file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
    git("add", "-A");
    git("commit", "-m", subject);
  };
  git("init", "-q");
  commit("chore: release server 1.2.3", "package.json", '{\n  "version": "1.2.3"\n}\n');
  git("tag", tag);
  for (const [index, [subject, file]] of commits.entries()) commit(subject, file, `${index}`);
  const result = Bun.spawnSync(["bash", script], { cwd: root, stdout: "pipe", stderr: "pipe" });
  return { code: result.exitCode, error: result.stderr.toString() };
}

test("a fix in the server after its last release stops the Mac release", () => {
  const result = check([["fix(web): correct a label", "apps/web/src/a.ts"]]);
  expect(result.code).toBe(1);
  expect(result.error).toContain("fix(web): correct a label");
});

test("a breaking change of any type stops it too", () => {
  expect(check([["refactor(core)!: drop a field", "packages/core/a.ts"]]).code).toBe(1);
  const footer = "chore: drop a field\n\nBREAKING CHANGE: the field is gone";
  expect(check([[footer, "packages/core/a.ts"]]).code).toBe(1);
});

test("Mac commits and server commits that never get a release do not stop it", () => {
  const result = check([
    ["feat(mac): add a widget", "apps/macos/a.swift"],
    ["refactor: move a helper", "packages/core/a.ts"],
    ["test: cover a case", "apps/server/a.test.ts"],
  ]);
  expect(result.code).toBe(0);
});

test("a missing server tag stops it", () => {
  const result = check([], "v1.2.2");
  expect(result.code).toBe(1);
  expect(result.error).toContain("no tag v1.2.3");
});
