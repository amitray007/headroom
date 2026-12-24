import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";

const launchdLabel = "club.theblank.headroom";

export type ServiceAction = "install" | "uninstall" | "status";

interface CommandResult {
  readonly code: number;
  readonly output: string;
}

/** Everything the service commands touch, injected so tests never run launchctl or write files. */
export interface ServiceDeps {
  readonly platform: string;
  readonly home: string;
  readonly uid: number;
  readonly execPath: string;
  /** The installing shell's environment. The service keeps PATH, to find the sign-in CLIs, and the owner's settings. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Folder that relative paths in `env` start from. */
  readonly cwd: string;
  /** Parent of the data directory; the macOS log lives there. */
  readonly logDir: string;
  /** HEADROOM_APP_BUNDLE_ID: the Mac app that bundles this binary, so Login Items shows the agent under its name. */
  readonly bundleId?: string | undefined;
  run(command: readonly string[]): CommandResult;
  writeFile(path: string, content: string): void;
  removeFile(path: string): void;
  exists(path: string): boolean;
  /** The file a path leads to through its links, or undefined when there is none. */
  realPath(path: string): string | undefined;
}

export interface ServiceOutcome {
  readonly code: number;
  readonly lines: readonly string[];
}

const pathVariable = /_(DIR|FILE|HOME)$/;

/** The service starts in another folder, so a relative path would point elsewhere. A bare CLI name stays: it is looked up on PATH. */
function absoluteSetting(name: string, value: string, cwd: string): string {
  const isPath = pathVariable.test(name) || (name.endsWith("_BIN") && value.includes("/"));
  return isPath ? resolve(cwd, value) : value;
}

/** Other XDG_ variables, such as XDG_SESSION_ID, describe the shell session that ends at logout. */
const ownerSetting = /^(HEADROOM_|XDG_(CONFIG|DATA|STATE|CACHE)_HOME$)/;

/** The settings set at install time, without the bundle id, which only names the login item. */
function ownerSettings({ env, cwd }: Pick<ServiceDeps, "env" | "cwd">): Record<string, string> {
  const settings: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (!value || !ownerSetting.test(name) || name === "HEADROOM_APP_BUNDLE_ID") continue;
    settings[name] = absoluteSetting(name, value, cwd);
  }
  return settings;
}

function serviceEnvironment(deps: ServiceDeps): Record<string, string> {
  const path = deps.env["PATH"];
  return { ...(path ? { PATH: path } : {}), ...ownerSettings(deps) };
}

/** Names only: a value may be private. */
function savedSettingsLines(deps: ServiceDeps): string[] {
  const names = Object.keys(ownerSettings(deps));
  if (names.length === 0) return [];
  return [`The service keeps these settings: ${names.join(", ")}. Change one, then install again.`];
}

const xmlEscape = (s: string): string =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

export function plistPath(home: string): string {
  return `${home}/Library/LaunchAgents/${launchdLabel}.plist`;
}

export function unitPath(home: string): string {
  return `${home}/.config/systemd/user/headroom.service`;
}

const bundleIdPattern = /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** A reverse-DNS id such as `club.theblank.headroom.mac`. */
function isBundleId(value: string | undefined): value is string {
  return value !== undefined && value.length <= 155 && bundleIdPattern.test(value);
}

export function launchdPlist(
  execPath: string,
  logPath: string,
  environment: Readonly<Record<string, string>>,
  bundleId?: string,
): string {
  const associated = isBundleId(bundleId)
    ? `  <key>AssociatedBundleIdentifiers</key>
  <array>
    <string>${xmlEscape(bundleId)}</string>
  </array>
`
    : "";
  const variables = Object.entries(environment)
    .map(
      ([name, value]) =>
        `    <key>${xmlEscape(name)}</key>\n    <string>${xmlEscape(value)}</string>\n`,
    )
    .join("");
  const env = variables
    ? `  <key>EnvironmentVariables</key>
  <dict>
${variables}  </dict>
`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${launchdLabel}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(execPath)}</string>
    <string>start</string>
  </array>
${env}${associated}  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${xmlEscape(logPath)}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(logPath)}</string>
</dict>
</plist>
`;
}

/** A double-quoted systemd word. `%` starts a specifier and a raw line break ends the setting. */
const systemdQuote = (s: string): string =>
  `"${s.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("%", "%%").replaceAll("\n", "\\n")}"`;

export function systemdUnit(
  execPath: string,
  environment: Readonly<Record<string, string>>,
): string {
  const env = Object.entries(environment)
    .map(([name, value]) => `Environment=${systemdQuote(`${name}=${value}`)}\n`)
    .join("");
  return `[Unit]
Description=Headroom, AI account allowances dashboard
After=network-online.target

[Service]
ExecStart=${systemdQuote(execPath)} start
${env}Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
`;
}

/** True when the running executable is the Bun runtime instead of the compiled binary. */
export function isBunRuntime(execPath: string): boolean {
  return /^bun(-debug)?$/.test(basename(execPath));
}

/** Where npx, bunx, uvx and `pipx run` unpack a package they may delete at any time. */
const packageCache =
  /\/_npx\/|\/bunx-\d+-|\/(archive|environments)-v\d+\/|\/(\.cache|Caches)\/pipx\/|\/pipx\/\.cache\//;

/** Version folders that an upgrade deletes, and the link beside each that the tool keeps current. */
const versionFolders = [
  { folder: /^(.*)\/Cellar\/[^/]+\/[^/]+\/bin\/([^/]+)$/, link: "$1/bin/$2" },
  { folder: /^(.*\/mise\/installs\/[^/]+)\/[^/]+\/(.+)$/, link: "$1/latest/$2" },
];

/** The path that still works after an upgrade, when it leads to this same binary now. */
function stableExecPath(deps: ServiceDeps): string {
  const current = deps.realPath(deps.execPath);
  const link = versionFolders
    .filter(({ folder }) => folder.test(deps.execPath))
    .map((version) => deps.execPath.replace(version.folder, version.link))
    .find((path) => current !== undefined && deps.realPath(path) === current);
  return link ?? deps.execPath;
}

export function runService(action: ServiceAction, deps: ServiceDeps): ServiceOutcome {
  if (deps.platform !== "darwin" && deps.platform !== "linux") {
    return { code: 1, lines: [`service is not supported on ${deps.platform}`] };
  }
  if (action === "install" && isBunRuntime(deps.execPath)) {
    return {
      code: 1,
      lines: ["service install needs the compiled headroom binary, not bun. Run ./dist/headroom."],
    };
  }
  if (action === "install" && packageCache.test(deps.execPath)) {
    return {
      code: 1,
      lines: [
        "This copy of Headroom is in a temporary package cache, so a login service would stop working when the cache is cleaned.",
        "Install Headroom first, with one of these:",
        "  npm i -g headroomhq",
        "  uv tool install headroomhq",
        "Then run `headroom service install`.",
      ],
    };
  }
  return deps.platform === "darwin" ? macService(action, deps) : linuxService(action, deps);
}

function macService(action: ServiceAction, deps: ServiceDeps): ServiceOutcome {
  const plist = plistPath(deps.home);
  const domain = `gui/${deps.uid}`;
  const target = `${domain}/${launchdLabel}`;
  if (action === "status") {
    const installed = deps.exists(plist);
    const running = installed && deps.run(["launchctl", "print", target]).code === 0;
    return { code: 0, lines: [`installed: ${installed}`, `running: ${running}`] };
  }
  if (action === "uninstall") {
    deps.run(["launchctl", "bootout", target]);
    if (deps.exists(plist)) deps.removeFile(plist);
    return { code: 0, lines: ["Headroom no longer starts at login."] };
  }
  deps.writeFile(
    plist,
    launchdPlist(
      stableExecPath(deps),
      `${deps.logDir}/headroom.log`,
      serviceEnvironment(deps),
      deps.bundleId,
    ),
  );
  deps.run(["launchctl", "bootout", target]); // Reinstall: drop a loaded copy, ignore "not loaded".
  const result = deps.run(["launchctl", "bootstrap", domain, plist]);
  if (result.code !== 0) {
    return { code: 1, lines: [`launchctl bootstrap failed: ${result.output.trim()}`] };
  }
  return {
    code: 0,
    lines: [
      `Installed ${plist}`,
      `Headroom starts at login. Log: ${deps.logDir}/headroom.log`,
      ...savedSettingsLines(deps),
    ],
  };
}

function linuxService(action: ServiceAction, deps: ServiceDeps): ServiceOutcome {
  const unit = unitPath(deps.home);
  if (action === "status") {
    const installed = deps.exists(unit);
    const running =
      installed && deps.run(["systemctl", "--user", "is-active", "--quiet", "headroom"]).code === 0;
    return { code: 0, lines: [`installed: ${installed}`, `running: ${running}`] };
  }
  if (action === "uninstall") {
    deps.run(["systemctl", "--user", "disable", "--now", "headroom"]);
    if (deps.exists(unit)) deps.removeFile(unit);
    deps.run(["systemctl", "--user", "daemon-reload"]);
    return { code: 0, lines: ["Headroom no longer starts at login."] };
  }
  deps.writeFile(unit, systemdUnit(stableExecPath(deps), serviceEnvironment(deps)));
  deps.run(["systemctl", "--user", "daemon-reload"]);
  // `enable --now` leaves a running service on its old settings, so a reinstall needs the restart.
  for (const verb of ["enable", "restart"]) {
    const result = deps.run(["systemctl", "--user", verb, "headroom"]);
    if (result.code !== 0) {
      return { code: 1, lines: [`systemctl ${verb} failed: ${result.output.trim()}`] };
    }
  }
  return {
    code: 0,
    lines: [
      `Installed ${unit}`,
      "Headroom starts at login. Logs: journalctl --user -u headroom",
      ...savedSettingsLines(deps),
      "On a headless server, run `loginctl enable-linger $USER` so it starts at boot without a login.",
    ],
  };
}

/** Real dependencies for the running machine. */
export function systemServiceDeps(
  base: Pick<ServiceDeps, "home" | "logDir" | "env" | "cwd" | "bundleId">,
): ServiceDeps {
  return {
    ...base,
    platform: process.platform,
    uid: process.getuid?.() ?? 0,
    execPath: process.execPath,
    run(command) {
      try {
        const result = Bun.spawnSync([...command], { stdin: "ignore" });
        return {
          code: result.exitCode,
          output: `${result.stdout.toString()}${result.stderr.toString()}`,
        };
      } catch (error) {
        return { code: 127, output: error instanceof Error ? error.message : "command failed" };
      }
    },
    writeFile(path, content) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    },
    removeFile: (path) => rmSync(path, { force: true }),
    exists: (path) => existsSync(path),
    realPath(path) {
      try {
        return realpathSync(path);
      } catch {
        return undefined;
      }
    },
  };
}
