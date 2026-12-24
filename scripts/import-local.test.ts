import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

const script = resolve(import.meta.dir, "../deploy/import-local.sh");
const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

// The fake daemon knows the containers in $FAKE_CONTAINERS. `run` executes the copy script with the
// container's paths moved to temporary folders; `chown` needs root and the app user, so it is a no-op.
const fakeDocker = `#!/bin/bash
set -eu
printf '%s\\n' "$*" >> "$FAKE_ROOT/log"
case "$1" in
  ps)
    all=$*
    if [[ "$all" == *project=* ]]; then
      project=\${all##*project=}; project=\${project%% *}
      grep " $project$" "$FAKE_ROOT/containers" || true
    else cat "$FAKE_ROOT/containers"; fi ;;
  inspect) if [[ "$*" == *Mounts* ]]; then cat "$FAKE_ROOT/mounts"; else echo sha256:abc; fi ;;
  stop) ;;
  run)
    for arg in "$@"; do case "$arg" in BACKUP=*) export "$arg" ;; esac; done
    body=\${!#}
    body=$(sed -e "s#/var/lib/headroom/data#$FAKE_ROOT/data#g" -e "s#/etc/headroom#$FAKE_ROOT/keys#g" \\
      -e "s#/import/#$FAKE_ROOT/import/#g" <<<"$body")
    chown() { :; }; export -f chown
    bash -c "$body" ;;
  *) exit 99 ;;
esac
`;

function setUp(containers: string, mounts = "/var/lib/headroom/data\n/etc/headroom\n") {
  const root = mkdtempSync(join(tmpdir(), "headroom-import-"));
  folders.push(root);
  for (const folder of ["bin", "data", "keys", "import"]) mkdirSync(join(root, folder));
  writeFileSync(join(root, "bin/docker"), fakeDocker, { mode: 0o755 });
  writeFileSync(join(root, "containers"), containers);
  writeFileSync(join(root, "mounts"), mounts);
  writeFileSync(join(root, "import/headroom.db"), "new db");
  writeFileSync(join(root, "import/headroom.key"), "new key");
  writeFileSync(join(root, "import/headroom.auth-secret"), "new secret");
  writeFileSync(join(root, "data/headroom.db"), "old db");
  writeFileSync(join(root, "data/headroom.db-wal"), "old wal");
  writeFileSync(join(root, "keys/master.key"), "old key");
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  return {
    root,
    read,
    run: (...args: string[]) => {
      const result = Bun.spawnSync(["bash", script, join(root, "import"), ...args], {
        env: {
          ...process.env,
          PATH: `${join(root, "bin")}${delimiter}${process.env.PATH ?? ""}`,
          FAKE_ROOT: root,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      return { code: result.exitCode, error: result.stderr.toString() };
    },
  };
}

test("it replaces the files in the running deployment's volumes and keeps the old ones", () => {
  const { root, read, run } = setUp("abc123 dokploy-headroom-x1\n");
  expect(run()).toEqual({ code: 0, error: "" });
  expect(read("log")).toContain("--volumes-from abc123");
  expect(read("data/headroom.db")).toBe("new db");
  expect(read("keys/master.key")).toBe("new key");
  expect(read("keys/auth.secret")).toBe("new secret");
  expect(existsSync(join(root, "data/headroom.db-wal"))).toBe(false);
  const backup = readdirSync(join(root, "data")).find((name) => name.startsWith("before-import-"));
  expect(read(`data/${backup}/headroom.db`)).toBe("old db");
  expect(read(`data/${backup}/headroom.db-wal`)).toBe("old wal");
  expect(read(`keys/${backup}/master.key`)).toBe("old key");
});

test("it stops when no deployment has started, instead of filling unused volumes", () => {
  const { read, run } = setUp("");
  const result = run();
  expect(result.code).toBe(1);
  expect(result.error).toContain("start the deployment once");
  expect(read("log")).not.toContain("run --rm");
});

test("it asks for the project name when the host runs several deployments", () => {
  const { read, run } = setUp("abc123 headroom\ndef456 dokploy-headroom-x1\n");
  const result = run();
  expect(result.code).toBe(1);
  expect(result.error).toContain("def456 dokploy-headroom-x1");
  expect(read("data/headroom.db")).toBe("old db");
  expect(run("dokploy-headroom-x1").code).toBe(0);
  expect(read("log")).toContain("--volumes-from def456");
});

test("it stops when the container keeps its data outside a volume", () => {
  const { read, run } = setUp("abc123 headroom\n", "/var/lib/headroom/data\n");
  const result = run();
  expect(result.code).toBe(1);
  expect(result.error).toContain("no volume at /etc/headroom");
  expect(read("log")).not.toContain("stop");
});
