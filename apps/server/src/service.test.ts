import { expect, test } from "bun:test";

import {
  isBunRuntime,
  launchdPlist,
  plistPath,
  runService,
  type ServiceDeps,
  systemdUnit,
  unitPath,
} from "./service.ts";

function fake(platform: string, overrides: Partial<ServiceDeps> = {}) {
  const commands: string[][] = [];
  const written = new Map<string, string>();
  const removed: string[] = [];
  const deps: ServiceDeps = {
    platform,
    home: "/home/amy",
    uid: 501,
    execPath: "/usr/local/bin/headroom",
    env: { PATH: "/usr/bin:/opt/bin" },
    cwd: "/work",
    logDir: "/home/amy/logs",
    run: (command) => {
      commands.push([...command]);
      return { code: 0, output: "" };
    },
    writeFile: (path, content) => void written.set(path, content),
    removeFile: (path) => void removed.push(path),
    exists: (path) => written.has(path),
    realPath: (path) => path,
    ...overrides,
  };
  return { deps, commands, written, removed };
}

test("launchd plist runs the binary at load and keeps it alive", () => {
  const plist = launchdPlist("/opt/h&h/headroom", "/logs/headroom.log", { PATH: "/usr/bin" });
  expect(plist).toContain("<string>club.theblank.headroom</string>");
  expect(plist).toContain("<string>/opt/h&amp;h/headroom</string>\n    <string>start</string>");
  expect(plist).toContain("<key>RunAtLoad</key>\n  <true/>");
  expect(plist).toContain("<key>KeepAlive</key>\n  <true/>");
  expect(plist).toContain("<key>StandardErrorPath</key>\n  <string>/logs/headroom.log</string>");
  expect(plist).toContain("<key>PATH</key>");
  expect(launchdPlist("/h", "/l", {})).not.toContain("EnvironmentVariables");
});

test("systemd unit restarts on failure", () => {
  const unit = systemdUnit("/usr/local/bin/headroom", { PATH: "/usr/bin" });
  expect(unit).toContain('ExecStart="/usr/local/bin/headroom" start');
  expect(unit).toContain("Restart=on-failure");
  expect(unit).toContain('Environment="PATH=/usr/bin"');
});

test("macOS install writes the plist then bootstraps it", () => {
  const { deps, commands, written } = fake("darwin");
  const outcome = runService("install", deps);
  expect(outcome.code).toBe(0);
  expect(written.get(plistPath("/home/amy"))).toContain("ProgramArguments");
  expect(written.get(plistPath("/home/amy"))).toContain("/home/amy/logs/headroom.log");
  expect(commands.at(-1)).toEqual([
    "launchctl",
    "bootstrap",
    "gui/501",
    "/home/amy/Library/LaunchAgents/club.theblank.headroom.plist",
  ]);
});

const ownerEnv = {
  PATH: "/usr/bin",
  HOME: "/home/amy",
  SECRET_TOKEN: "not ours",
  HEADROOM_DATA_DIR: "state/data",
  HEADROOM_MASTER_KEY_FILE: "/etc/headroom/key",
  HEADROOM_CODEX_BIN: "codex",
  HEADROOM_CLAUDE_BIN: "./bin/claude",
  HEADROOM_TELEMETRY: "false",
  HEADROOM_PUBLIC_URL: "",
  HEADROOM_LOG_LEVEL: 'a&b <c> "50%" d\\e',
  HEADROOM_APP_BUNDLE_ID: "club.theblank.headroom.mac",
  XDG_CONFIG_HOME: "conf",
  XDG_SESSION_ID: "7",
};

test("macOS install keeps the owner's settings with absolute paths", () => {
  const { deps, written } = fake("darwin", { env: ownerEnv });
  const outcome = runService("install", deps);
  const plist = written.get(plistPath("/home/amy")) ?? "";
  const saved = Object.fromEntries(
    [...plist.matchAll(/^ {4}<key>(.*)<\/key>\n {4}<string>(.*)<\/string>$/gm)].map((m) => [
      m[1],
      m[2],
    ]),
  );
  expect(saved).toEqual({
    PATH: "/usr/bin",
    HEADROOM_DATA_DIR: "/work/state/data",
    HEADROOM_MASTER_KEY_FILE: "/etc/headroom/key",
    HEADROOM_CODEX_BIN: "codex",
    HEADROOM_CLAUDE_BIN: "/work/bin/claude",
    HEADROOM_TELEMETRY: "false",
    HEADROOM_LOG_LEVEL: 'a&amp;b &lt;c&gt; "50%" d\\e',
    XDG_CONFIG_HOME: "/work/conf",
  });
  const printed = outcome.lines.join("\n");
  expect(printed).toContain("HEADROOM_DATA_DIR");
  expect(printed).not.toContain("/etc/headroom/key");
});

test("Linux install keeps the owner's settings, quoted for systemd", () => {
  const { deps, written } = fake("linux", { env: ownerEnv });
  const outcome = runService("install", deps);
  const lines = (written.get(unitPath("/home/amy")) ?? "")
    .split("\n")
    .filter((line) => line.startsWith("Environment="));
  expect(lines).toEqual([
    'Environment="PATH=/usr/bin"',
    'Environment="HEADROOM_DATA_DIR=/work/state/data"',
    'Environment="HEADROOM_MASTER_KEY_FILE=/etc/headroom/key"',
    'Environment="HEADROOM_CODEX_BIN=codex"',
    'Environment="HEADROOM_CLAUDE_BIN=/work/bin/claude"',
    'Environment="HEADROOM_TELEMETRY=false"',
    'Environment="HEADROOM_LOG_LEVEL=a&b <c> \\"50%%\\" d\\\\e"',
    'Environment="XDG_CONFIG_HOME=/work/conf"',
  ]);
  expect(outcome.lines.join("\n")).not.toContain("/etc/headroom/key");
});

test("macOS uninstall boots out and deletes the plist", () => {
  const { deps, commands, written, removed } = fake("darwin");
  written.set(plistPath("/home/amy"), "x");
  expect(runService("uninstall", deps).code).toBe(0);
  expect(commands).toEqual([["launchctl", "bootout", "gui/501/club.theblank.headroom"]]);
  expect(removed).toEqual([plistPath("/home/amy")]);
});

test("Linux install enables the user unit and hints about linger", () => {
  const { deps, commands, written } = fake("linux");
  const outcome = runService("install", deps);
  expect(written.get(unitPath("/home/amy"))).toContain("ExecStart=");
  expect(commands).toEqual([
    ["systemctl", "--user", "daemon-reload"],
    ["systemctl", "--user", "enable", "headroom"],
    ["systemctl", "--user", "restart", "headroom"],
  ]);
  expect(outcome.lines.join("\n")).toContain("enable-linger");
});

test("status reports installed and running", () => {
  const { deps, written } = fake("linux");
  expect(runService("status", deps).lines).toEqual(["installed: false", "running: false"]);
  written.set(unitPath("/home/amy"), "x");
  expect(runService("status", deps).lines).toEqual(["installed: true", "running: true"]);
});

test("install refuses to run under bun and failures surface", () => {
  const bun = fake("darwin", { execPath: "/opt/homebrew/bin/bun" });
  expect(runService("install", bun.deps).code).toBe(1);
  expect(bun.commands).toEqual([]);
  expect(bun.written.size).toBe(0);
  expect(isBunRuntime("/x/headroom")).toBe(false);
  const failing = fake("linux", { run: () => ({ code: 1, output: "no bus" }) });
  expect(runService("install", failing.deps).lines[0]).toContain("no bus");
  expect(runService("install", fake("win32").deps).code).toBe(1);
});

test("install points the service at the link that survives an upgrade", () => {
  const cases = [
    ["/opt/homebrew/Cellar/headroom/0.2.0/bin/headroom", "/opt/homebrew/bin/headroom"],
    [
      "/home/amy/.local/share/mise/installs/github-amitray007-headroom/0.2.0/headroom",
      "/home/amy/.local/share/mise/installs/github-amitray007-headroom/latest/headroom",
    ],
  ] as const;
  for (const [execPath, link] of cases) {
    const install = (linkTarget: string | undefined) => {
      const { deps, written } = fake("linux", {
        execPath,
        realPath: (path) => (path === link ? linkTarget : path),
      });
      expect(runService("install", deps).code).toBe(0);
      return written.get(unitPath("/home/amy"));
    };
    expect(install(execPath)).toContain(`ExecStart="${link}" start`);
    // A missing link, or one that leads to another version, would start the wrong binary.
    expect(install(undefined)).toContain(`ExecStart="${execPath}" start`);
    expect(install("/elsewhere/headroom")).toContain(`ExecStart="${execPath}" start`);
  }
});

test("install refuses a package runner's cache and allows a permanent package", () => {
  const platform = "node_modules/@headroomhq/linux-x64/bin/headroom";
  const site = "lib/python3.13/site-packages/headroomhq/bin/headroom";
  for (const execPath of [
    `/home/amy/.npm/_npx/0a1b2c/${platform}`,
    `/tmp/bunx-501-headroomhq@latest/${platform}`,
    `/home/amy/.cache/uv/archive-v0/Xy12/${site}`,
    `/home/amy/.cache/uv/environments-v2/Xy12/${site}`,
    `/home/amy/.cache/pipx/0a1b2c/${site}`,
    `/home/amy/.local/share/pipx/.cache/0a1b2c/${site}`,
    `/Users/amy/Library/Caches/pipx/0a1b2c/${site}`,
  ]) {
    const { deps, commands, written } = fake("linux", { execPath });
    const outcome = runService("install", deps);
    expect(outcome.code).toBe(1);
    expect(outcome.lines.join("\n")).toContain("npm i -g headroomhq");
    expect([commands.length, written.size]).toEqual([0, 0]);
    expect(runService("uninstall", deps).code).toBe(0);
  }
  for (const execPath of [
    `/usr/local/lib/node_modules/headroomhq/${platform}`,
    `/home/amy/.local/share/uv/tools/headroomhq/${site}`,
  ]) {
    expect(runService("install", fake("linux", { execPath }).deps).code).toBe(0);
  }
});

test("launchd plist names the Mac app that bundles the binary", () => {
  const plist = launchdPlist("/h", "/l", {}, "club.theblank.headroom.mac");
  expect(plist).toContain(
    "<key>AssociatedBundleIdentifiers</key>\n  <array>\n    <string>club.theblank.headroom.mac</string>\n  </array>",
  );
  expect(launchdPlist("/h", "/l", {})).not.toContain("AssociatedBundleIdentifiers");
});

test("an invalid bundle id is ignored", () => {
  for (const bad of ["", "nodots", "a..b", "a.b c", "<x>.y", "a.b/c", `a.${"b".repeat(160)}`]) {
    expect(launchdPlist("/h", "/l", {}, bad)).not.toContain("AssociatedBundleIdentifiers");
  }
});

test("service install writes the bundle id from the environment into the plist", () => {
  const { deps, written } = fake("darwin", { bundleId: "club.theblank.headroom.mac" });
  expect(runService("install", deps).code).toBe(0);
  expect(written.get(plistPath("/home/amy"))).toContain("club.theblank.headroom.mac");
  const plain = fake("darwin");
  runService("install", plain.deps);
  expect(plain.written.get(plistPath("/home/amy"))).not.toContain("AssociatedBundleIdentifiers");
});
