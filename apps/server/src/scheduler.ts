import type {
  AttemptStore,
  CollectionService,
  ConnectionStore,
  ConnectService,
  SnapshotStore,
} from "@headroom/core";

import { calibratedIntervalMs, calibrationLookbackMs } from "./refresh-calibration.ts";

/**
 * Periodic tick: expire overdue attempts, then collect every connection that is due and run the
 * watch hook on every ready connection.
 * Due means no run yet, a Retry-After that has passed, an urgent need, or the connection's
 * calibrated interval plus a per-connection jitter elapsed since the last run started. One
 * connection at a time.
 */
export interface SchedulerOptions {
  readonly connections: ConnectionStore;
  readonly attempts: AttemptStore;
  /** Expires overdue attempts, so a connector can remove what a half-finished sign-in left behind. */
  readonly connect: Pick<ConnectService, "expire">;
  readonly snapshots: SnapshotStore;
  readonly collection: CollectionService;
  /** Account events, pruned with the same cutoff as snapshots. */
  readonly events?: { prune(cutoff: Date): number };
  /**
   * Runs after a collection that succeeded, for example the auto-reset rule. Its failure is
   * logged by class and never stops the other connections.
   */
  readonly afterCollect?: (connectionId: string, now: number) => Promise<unknown>;
  /**
   * Runs on every tick for each ready connection, due or not, for example the use-before-expiry
   * rule, which must act within minutes of a credit's expiry. Its failure is logged by class.
   */
  readonly watch?: (connectionId: string, now: number) => Promise<unknown>;
  /**
   * True when a connection needs a reading before its interval is up, for example a banked reset
   * about to expire. A Retry-After or a run in progress still holds it back.
   */
  readonly urgent?: (connectionId: string, now: number) => boolean;
  /**
   * The owner's interval: the shortest a connection's calibrated interval can be (ADR 0008). A
   * getter lets a settings change apply at the next tick without a restart.
   */
  readonly intervalMs: number | (() => number);
  readonly tickMs?: number;
  /** Runs after each tick that did its work, for example to deliver notifications. Its failure never stops the scheduler. */
  readonly afterTick?: (now: number) => Promise<void> | void;
  /** Days of history to keep. A getter, so a settings change applies at the next prune. Absent means never prune. */
  readonly retentionDays?: () => number;
  readonly now?: () => Date;
  readonly log?: (level: "debug" | "info" | "warn" | "error", message: string) => void;
  /** Receives each caught error with where it happened, for error tracking. Its failure is ignored. */
  readonly report?: (where: string, error: unknown) => void;
}

/** How often old history is pruned. The first prune runs on the first tick after startup. */
export const pruneEveryMs = 6 * 60 * 60_000;

/** How long a calibrated interval is kept when nothing else changed, so a slow-down leaving the lookback counts. */
const recalibrateEveryMs = 60 * 60_000;

const dayMs = 86_400_000;

export class Scheduler {
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private stopped = false;
  private current: Promise<string[]> | null = null;
  private lastPruneAt: number | null = null;
  /** Calibrated interval per connection, with the inputs it was computed from. */
  private readonly calibrated = new Map<string, { key: string; ms: number }>();
  private readonly now: () => Date;

  constructor(private readonly deps: SchedulerOptions) {
    this.now = deps.now ?? (() => new Date());
  }

  /** Log a caught error and hand it to error tracking. */
  private fail(where: string, message: string, error: unknown): void {
    this.deps.log?.("error", message);
    try {
      this.deps.report?.(where, error);
    } catch {
      // Error tracking never stops the scheduler.
    }
  }

  start(): void {
    if (this.timer) return;
    this.stopped = false;
    const run = (): void => {
      this.tick().catch((error: unknown) =>
        this.fail("tick", `tick failed: ${errorClass(error)}`, error),
      );
    };
    this.timer = setInterval(run, this.deps.tickMs ?? 30_000);
    run();
  }

  /** Stop scheduling. Resolves when the tick in flight, if any, has finished its current connection. */
  stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    return (this.current ?? Promise.resolve()).then(
      () => undefined,
      () => undefined,
    );
  }

  /** One pass. Returns the ids collected. Re-entrant calls are skipped. */
  async tick(): Promise<string[]> {
    if (this.running) return [];
    this.running = true;
    const pass = this.pass();
    this.current = pass;
    try {
      return await pass;
    } finally {
      this.running = false;
      this.current = null;
    }
  }

  private async pass(): Promise<string[]> {
    const collected: string[] = [];
    try {
      for (const id of this.deps.attempts.listOverdue()) {
        try {
          // eslint-disable-next-line no-await-in-loop -- one connector cleanup at a time
          await this.deps.connect.expire(id);
          this.deps.log?.("info", `expired attempt ${id}`);
        } catch (error) {
          this.fail("expire attempt", `expiring attempt ${id} failed: ${errorClass(error)}`, error);
        }
      }
      const connections = this.deps.connections.list();
      this.forgetCalibrationsExcept(new Set(connections.map((connection) => connection.id)));
      for (const connection of connections) {
        if (this.stopped) break;
        // One connection failing (deleted mid-tick, a decrypt error) must not skip the others.
        try {
          if (connection.state !== "ready" && connection.state !== "partial") continue;
          if (this.isDue(connection.id)) {
            // Sequential on purpose: one provider request at a time keeps rate limits predictable.
            // eslint-disable-next-line no-await-in-loop -- collections must not run concurrently
            const outcome = await this.deps.collection.run(
              connection.id,
              `scheduler:${connection.id}`,
            );
            this.deps.log?.("debug", `collected ${connection.id}: ${outcome.status}`);
            if (outcome.status === "collected" || outcome.status === "failed")
              collected.push(connection.id);
            if (outcome.status === "collected")
              // eslint-disable-next-line no-await-in-loop -- a rule may act on the account before the next one is collected
              await this.runHook("after-collect", this.deps.afterCollect, connection.id);
          }
          // eslint-disable-next-line no-await-in-loop -- a rule may act on the account before the next one is collected
          await this.runHook("watch", this.deps.watch, connection.id);
        } catch (error) {
          // The class only: the message could carry provider text.
          this.fail("collect", `collecting ${connection.id} failed: ${errorClass(error)}`, error);
        }
      }
    } finally {
      await this.runAfterTick();
    }
    return collected;
  }

  /** Runs a per-connection hook, if set. Its failure is logged by class only and never thrown. */
  private async runHook(
    name: string,
    hook: ((connectionId: string, now: number) => Promise<unknown>) | undefined,
    connectionId: string,
  ): Promise<void> {
    if (!hook) return;
    try {
      await hook(connectionId, this.now().getTime());
    } catch (error) {
      this.fail(`${name} hook`, `${name} hook failed: ${errorClass(error)}`, error);
    }
  }

  /** Delete history past the retention period, at most every six hours. Logs counts only and never throws. */
  private prune(): void {
    const days = this.deps.retentionDays;
    if (!days) return;
    const now = this.now().getTime();
    if (this.lastPruneAt !== null && now - this.lastPruneAt < pruneEveryMs) return;
    // Set before the work, so a failing prune waits for the next window instead of every tick.
    this.lastPruneAt = now;
    try {
      const cutoff = new Date(now - days() * dayMs);
      const pruned = this.deps.snapshots.prune(cutoff);
      const events = this.deps.events?.prune(cutoff) ?? 0;
      this.deps.log?.(
        "info",
        `pruned history: ${pruned.snapshots} snapshots, ${pruned.syncRuns} runs, ${events} events`,
      );
    } catch (error) {
      this.fail("history prune", `history prune failed: ${errorClass(error)}`, error);
    }
  }

  private async runAfterTick(): Promise<void> {
    this.prune();
    if (!this.deps.afterTick) return;
    try {
      await this.deps.afterTick(this.now().getTime());
    } catch (error) {
      // The class only: the message could carry a URL with a secret in it.
      this.fail("after-tick hook", `after-tick hook failed: ${errorClass(error)}`, error);
    }
  }

  isDue(connectionId: string): boolean {
    const run = this.deps.snapshots.latestRun(connectionId);
    if (!run) return true;
    const now = this.now().getTime();
    // An open run is in progress, unless it is older than a lease lasts: its owner is gone.
    if (!run.finishedAt) return now - run.startedAt.getTime() >= this.deps.collection.leaseTtlMs;
    if (run.retryAfter) return now >= run.retryAfter.getTime();
    const interval = this.intervalFor(connectionId, run.id);
    if (now - run.startedAt.getTime() >= interval + jitter(connectionId, interval)) return true;
    return this.deps.urgent?.(connectionId, now) === true;
  }

  /**
   * The connection's calibrated interval, replayed from its recent runs when its newest run or
   * the owner's interval changed, and at least every `recalibrateEveryMs`.
   */
  private intervalFor(connectionId: string, latestRunId: string): number {
    const { intervalMs } = this.deps;
    const floor = typeof intervalMs === "function" ? intervalMs() : intervalMs;
    const now = this.now().getTime();
    const key = `${latestRunId}:${floor}:${Math.floor(now / recalibrateEveryMs)}`;
    const cached = this.calibrated.get(connectionId);
    if (cached?.key === key) return cached.ms;
    const since = new Date(now - calibrationLookbackMs);
    const runs = this.deps.snapshots
      .runsSince(connectionId, since)
      .map((run) => ({ startedAt: run.startedAt.getTime(), outcome: run.outcome }));
    const ms = calibratedIntervalMs(runs, floor);
    this.calibrated.set(connectionId, { key, ms });
    return ms;
  }

  private forgetCalibrationsExcept(connectionIds: ReadonlySet<string>): void {
    for (const id of this.calibrated.keys()) if (!connectionIds.has(id)) this.calibrated.delete(id);
  }
}

function errorClass(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

/** Deterministic 0 to 10 percent of the interval so connections do not all fire together. */
function jitter(id: string, intervalMs: number): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return Math.floor(((hash % 1000) / 1000) * intervalMs * 0.1);
}
