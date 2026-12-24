import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Runs an official CLI once for sign-in. See "CLI login runner" in
 * docs/architecture/connections.md. The process lives only in memory, so an
 * attempt cannot survive a Headroom restart; the connector marks it failed.
 */

export interface CliLoginSpec {
  readonly attemptId: string;
  /** Command and arguments; argv[0] must be an absolute path or on the allowlisted PATH. */
  readonly command: readonly string[];
  /** Name of the environment variable that points the CLI at its config directory. */
  readonly homeVariable: string;
  /** Extra non-secret environment for this CLI. */
  readonly env?: Readonly<Record<string, string>>;
  /** Relative path under the attempt directory where the CLI writes its credentials file. */
  readonly credentialFile: string;
  readonly timeoutMs: number;
  readonly maxOutputBytes?: number;
}

export interface CliLoginStatus {
  readonly state: "running" | "exited" | "killed" | "timed_out";
  readonly exitCode: number | null;
  /** Redacted (see `redactOutput`), ANSI-stripped output collected so far, bounded. */
  readonly output: string;
  readonly credentialsPresent: boolean;
}

interface Running {
  readonly spec: CliLoginSpec;
  readonly dir: string;
  readonly process: ReturnType<typeof Bun.spawn>;
  readonly started: number;
  output: string;
  state: CliLoginStatus["state"];
  timer: ReturnType<typeof setTimeout> | null;
  /** Settles when the stopped process is gone or was given up on. Set once Headroom stops it. */
  stopped: Promise<void> | null;
}

/** What connectors depend on; CliLoginRunner implements it and tests substitute a fake. */
export interface LoginRunner {
  start(spec: CliLoginSpec): void;
  status(attemptId: string): CliLoginStatus | null;
  write(attemptId: string, line: string): void;
  readCredentials(attemptId: string): string | null;
  kill(attemptId: string): Promise<void>;
  cleanup(attemptId: string): Promise<void>;
}

export interface CliLoginRunnerOptions {
  /** Attempt directories live under here, one per attempt, mode 0700, deleted on cleanup. */
  readonly attemptsDir: string;
  /** PATH passed to the CLI. Default is the current process PATH. */
  readonly path?: string;
  readonly now?: () => number;
  /** How long a CLI gets to end after SIGTERM before SIGKILL. */
  readonly stopGraceMs?: number;
}

/** How long to wait for a process to go after SIGKILL. One stuck in the kernel must not hold up the caller. */
const killWaitMs = 1000;

export class CliLoginRunner implements LoginRunner {
  private readonly running = new Map<string, Running>();
  private readonly now: () => number;
  private readonly stopGraceMs: number;

  constructor(private readonly options: CliLoginRunnerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.stopGraceMs = options.stopGraceMs ?? 5000;
  }

  attemptDir(attemptId: string): string {
    if (!/^[A-Za-z0-9-]+$/.test(attemptId)) throw new Error("invalid attempt id");
    return resolve(join(this.options.attemptsDir, attemptId));
  }

  /** Spawn the CLI with an allowlisted environment inside a fresh attempt directory. */
  start(spec: CliLoginSpec): void {
    if (this.running.has(spec.attemptId)) throw new Error("attempt already running");
    const dir = this.attemptDir(spec.attemptId);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const shims = installShims(dir);
    const env: Record<string, string> = {
      PATH: `${shims}:${this.options.path ?? process.env["PATH"] ?? "/usr/bin:/bin"}`,
      HOME: dir,
      ...shimHomes(process.env),
      [spec.homeVariable]: dir,
      TERM: "dumb",
      NO_COLOR: "1",
      LANG: "C.UTF-8",
      BROWSER: join(shims, "open"),
      ...spec.env,
    };
    const child = Bun.spawn([...spec.command], {
      cwd: dir,
      env,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      // Its own process group, so a wrapper script's real CLI is stopped with it.
      detached: true,
    });
    const entry: Running = {
      spec,
      dir,
      process: child,
      started: this.now(),
      output: "",
      state: "running",
      timer: null,
      stopped: null,
    };
    this.running.set(spec.attemptId, entry);
    const limit = spec.maxOutputBytes ?? 64 * 1024;
    const pump = async (stream: ReadableStream<Uint8Array> | null): Promise<void> => {
      if (!stream) return;
      const decoder = new TextDecoder();
      for await (const chunk of stream) {
        if (entry.output.length >= limit) continue;
        entry.output = (entry.output + stripAnsi(decoder.decode(chunk, { stream: true }))).slice(
          0,
          limit,
        );
      }
    };
    void pump(child.stdout);
    void pump(child.stderr);
    void (async () => {
      await child.exited;
      if (entry.state === "running") entry.state = "exited";
      if (entry.timer) clearTimeout(entry.timer);
    })();
    entry.timer = setTimeout(() => void this.stop(entry, "timed_out"), spec.timeoutMs);
  }

  status(attemptId: string): CliLoginStatus | null {
    const entry = this.running.get(attemptId);
    if (!entry) return null;
    return {
      state: entry.state,
      exitCode: entry.process.exitCode,
      output: redactOutput(entry.output),
      credentialsPresent: existsSync(join(entry.dir, entry.spec.credentialFile)),
    };
  }

  /** Feed one line to the CLI, for flows that ask for a pasted code. Never logged. */
  write(attemptId: string, line: string): void {
    const entry = this.running.get(attemptId);
    if (!entry || entry.state !== "running") throw new Error("attempt is not running");
    const stdin = entry.process.stdin;
    if (!stdin || typeof stdin === "number") throw new Error("stdin unavailable");
    void Promise.resolve(stdin.write(`${line}\n`))
      .then(() => stdin.flush())
      .catch(() => undefined);
  }

  /** Read the credentials file the CLI wrote. Caller encrypts it and then calls cleanup. */
  readCredentials(attemptId: string): string | null {
    const entry = this.running.get(attemptId);
    if (!entry) return null;
    const path = join(entry.dir, entry.spec.credentialFile);
    return existsSync(path) ? readFileSync(path, "utf8") : null;
  }

  async kill(attemptId: string): Promise<void> {
    const entry = this.running.get(attemptId);
    if (entry) await this.stop(entry, "killed");
  }

  /** Stop every sign-in still running, for shutdown: a CLI in its own process group outlives Headroom. */
  async killAll(): Promise<void> {
    await Promise.all([...this.running.keys()].map((attemptId) => this.kill(attemptId)));
  }

  /** Resolves within the grace period and a second, whatever the process does. */
  private async stop(entry: Running, state: "killed" | "timed_out"): Promise<void> {
    if (entry.state === "running") {
      entry.state = state;
      entry.stopped = terminate(entry.process, this.stopGraceMs);
    }
    await entry.stopped;
  }

  /** Kill if needed and delete the attempt directory, including any credentials file. */
  async cleanup(attemptId: string): Promise<void> {
    const entry = this.running.get(attemptId);
    if (entry) {
      await this.kill(attemptId);
      if (entry.timer) clearTimeout(entry.timer);
      this.running.delete(attemptId);
    }
    rmSync(this.attemptDir(attemptId), { recursive: true, force: true });
  }

  /** Remove every attempt directory left behind by a previous process. */
  sweep(): number {
    if (!existsSync(this.options.attemptsDir)) return 0;
    let removed = 0;
    for (const name of readdir(this.options.attemptsDir)) {
      if (this.running.has(name)) continue;
      rmSync(join(this.options.attemptsDir, name), { recursive: true, force: true });
      removed += 1;
    }
    return removed;
  }
}

type Child = ReturnType<typeof Bun.spawn>;

/** SIGTERM, then SIGKILL for whatever is left of the process group. */
async function terminate(child: Child, graceMs: number): Promise<void> {
  signalGroup(child, "SIGTERM");
  await exitedWithin(child, graceMs);
  // Also after the leader ended: its own child may have ignored SIGTERM.
  signalGroup(child, "SIGKILL");
  await exitedWithin(child, killWaitMs);
}

function signalGroup(child: Child, signal: "SIGTERM" | "SIGKILL"): void {
  try {
    process.kill(-child.pid, signal);
  } catch {
    // No such group: it has ended, or the platform did not create one.
    child.kill(signal);
  }
}

function exitedWithin(child: Child, ms: number): Promise<unknown> {
  return Promise.race([child.exited, Bun.sleep(ms)]);
}

/**
 * Homes of version managers whose shims find the real CLI under the user's home. With HOME
 * redirected, a vite-plus `codex` shim cannot find Codex and runs `vp` itself, which rejects
 * `login`. These directories hold installed tools, not credentials.
 */
export function shimHomes(
  env: Readonly<Record<string, string | undefined>>,
  exists: (path: string) => boolean = existsSync,
): Record<string, string> {
  const vpHome = env["VP_HOME"] ?? (env["HOME"] ? join(env["HOME"], ".vite-plus") : undefined);
  return vpHome && exists(vpHome) ? { VP_HOME: vpHome } : {};
}

/**
 * macOS `security` answers for the Claude CLI's keychain storage. With HOME redirected there is
 * no keychain, macOS shows a "Keychain Not Found" dialog and the login ends without a file.
 * Claude Code (2.1.286, source-inspected) treats exit 44 from `find-generic-password` as "no
 * item" and any other non-zero, non-timeout exit as a definitive keychain failure, after which
 * it writes `.credentials.json` (mode 0600) under its config directory instead. The shim gives
 * exactly those answers, reads any stdin to /dev/null so a token payload never reaches a
 * terminal, and logs nothing.
 */
const securityShim = `#!/bin/sh
# Headroom: CLI logins must write their credentials file, never an OS keychain.
case "$1" in
  find-generic-password|delete-generic-password) exit 44 ;;
  -i) cat >/dev/null 2>&1; exit 1 ;;
  *) exit 1 ;;
esac
`;

/**
 * Shims first on the CLI's PATH, created per attempt:
 * - `open` and `xdg-open` do nothing. A CLI that finds them opens the sign-in page in a browser
 *   on the server, with a redirect to its own loopback listener. On the owner's machine that
 *   silently succeeds outside Headroom's flow; in a container it fails. Both are wrong, so the
 *   CLI falls back to printing the URL Headroom shows the owner.
 * - `security` refuses keychain storage so the CLI writes its credentials file.
 */
function installShims(dir: string): string {
  const bin = join(dir, "bin");
  mkdirSync(bin, { mode: 0o700 });
  for (const name of ["open", "xdg-open"]) {
    writeFileSync(join(bin, name), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  }
  writeFileSync(join(bin, "security"), securityShim, { mode: 0o700 });
  return bin;
}

function readdir(dir: string): string[] {
  try {
    return [...new Bun.Glob("*").scanSync({ cwd: dir, onlyFiles: false })];
  } catch {
    return [];
  }
}

// eslint-disable-next-line no-control-regex -- ANSI escape sequences are control characters by definition
const ansiPattern = /\u001B\[[0-9;?]*[ -/]*[@-~]/g;

export function stripAnsi(text: string): string {
  return text.replace(ansiPattern, "");
}

const redacted = "[redacted]";
const urlPattern = /(https?:\/\/\S+)/;
/** `access_token`, `refresh_token` and `id_token` as a JSON member (`"k": "v"`) or a `k=v` / `k: v` pair. */
const tokenMember =
  /(["']?\b(?:access|refresh|id)_token["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s"'&,;]+)/gi;
const bearer = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const jwt = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g;
const longHex = /\b[0-9a-fA-F]{32,}\b/g;
const longBase64 = /[A-Za-z0-9_+-]{40,}={0,2}/g;

/**
 * Mask secrets in CLI output before anyone reads it. Text inside a URL is left whole, because the
 * sign-in URL carries its own random `state` and challenge that the owner needs and that are not
 * credentials; only token members in a URL are masked. Sign-in codes such as `ABCD-EFGH` are short and
 * pass through. Applied to the whole buffer on every read, so a secret split across two chunks is caught.
 */
export function redactOutput(text: string): string {
  return text
    .split(urlPattern)
    .map((part, index) => {
      const masked = part.replace(tokenMember, `$1${redacted}`);
      if (index % 2 === 1) return masked;
      return masked
        .replace(bearer, `Bearer ${redacted}`)
        .replace(jwt, redacted)
        .replace(longHex, redacted)
        .replace(longBase64, redacted);
    })
    .join("");
}
