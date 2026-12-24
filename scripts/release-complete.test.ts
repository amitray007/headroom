import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

const script = resolve(import.meta.dir, "release-complete.sh");
const files = [
  "headroom-darwin-arm64.tar.gz",
  "headroom-darwin-x64.tar.gz",
  "headroom-linux-arm64.tar.gz",
  "headroom-linux-x64.tar.gz",
  "SHA256SUMS",
];

/** Runs the script against a fake `gh` that lists `names`, or fails when `names` is null. */
function complete(names: string[] | null) {
  const bin = mkdtempSync(join(tmpdir(), "headroom-release-complete-"));
  try {
    const body = names === null ? "exit 1" : `printf '%s\\n' ${names.join(" ")}`;
    writeFileSync(join(bin, "gh"), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
    const result = Bun.spawnSync(["bash", script, "1.2.3"], {
      env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` },
      stdout: "pipe",
    });
    return { code: result.exitCode, out: result.stdout.toString().trim() };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

test("a release with every file is complete, so the publish job leaves it alone", () => {
  expect(complete(files)).toEqual({ code: 0, out: "true" });
});

test("a release that lacks any one file can still be filled", () => {
  for (const missing of files) {
    expect(complete(files.filter((name) => name !== missing))).toEqual({ code: 0, out: "false" });
  }
});

test("an unreadable release fails instead of looking empty", () => {
  expect(complete(null)).toEqual({ code: 1, out: "" });
});
