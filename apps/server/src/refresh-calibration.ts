import type { SnapshotStore, SyncRunOutcome } from "@headroom/core";

/** One collection attempt, as calibration reads it. */
export interface RunSample {
  readonly startedAt: number;
  readonly outcome: SyncRunOutcome | null;
}

const minuteMs = 60_000;

/** Runs older than this are forgotten, so an account tries faster refreshes again after a week. */
const lookbackMs = 7 * 24 * 60 * minuteMs;
/** How long a computed interval is kept when nothing else changed, so a slow-down leaving the lookback counts. */
const recalibrateEveryMs = 60 * minuteMs;

/** The tuning of ADR 0008. */
const calibration = {
  capMs: 60 * minuteMs,
  growFactor: 2,
  successesBeforeShrink: 6,
  shrinkFactor: 0.85,
  /** How far above the widest spacing that was slowed down the interval must stay. */
  marginOverSlowed: 1.25,
} as const;

/**
 * The refresh interval one account has earned, replayed from its runs of the lookback, oldest
 * first. A slow-down doubles the interval; 6 successes in a row take 15 percent off it. It never
 * goes below `floorMs`, the owner's setting, or below 1.25 times the widest spacing that was
 * slowed down, and never above an hour unless the floor is higher. A spacing counts at most as
 * the interval: a slow-down after downtime or a Retry-After wait says nothing about longer gaps.
 */
export function calibratedIntervalMs(runs: readonly RunSample[], floorMs: number): number {
  const cap = Math.max(floorMs, calibration.capMs);
  const clamp = (ms: number): number => Math.min(cap, Math.max(floorMs, ms));
  let interval = floorMs;
  let widestSlowedMs = 0;
  let successes = 0;
  let previousStart: number | null = null;
  for (const run of runs) {
    // The first run's spacing is unknown; the interval is the best guess for it.
    const spacing = previousStart === null ? interval : run.startedAt - previousStart;
    previousStart = run.startedAt;
    if (run.outcome === "rate_limited") {
      widestSlowedMs = Math.max(widestSlowedMs, Math.min(spacing, interval));
      interval = clamp(interval * calibration.growFactor);
      successes = 0;
    } else if (run.outcome === "succeeded" || run.outcome === "partial") {
      successes += 1;
      if (successes === calibration.successesBeforeShrink) {
        successes = 0;
        interval = clamp(
          Math.max(
            interval * calibration.shrinkFactor,
            widestSlowedMs * calibration.marginOverSlowed,
          ),
        );
      }
    }
  }
  return Math.round(interval);
}

/**
 * Each connection's calibrated interval, for the scheduler and the overview alike. A result is
 * kept until the connection's newest run or the owner's interval changes, and at most an hour.
 */
export class RefreshCalibration {
  private readonly cache = new Map<string, { key: string; ms: number }>();

  constructor(
    private readonly deps: {
      readonly snapshots: Pick<SnapshotStore, "latestRun" | "runsSince">;
      /** The owner's interval, read on every call so a settings change applies at once. */
      readonly floorMs: () => number;
      readonly now: () => Date;
    },
  ) {}

  intervalMs(connectionId: string): number {
    const floor = this.deps.floorMs();
    const now = this.deps.now().getTime();
    const latest = this.deps.snapshots.latestRun(connectionId);
    // A run keeps its id when it finishes, so its finish time is part of the key.
    const runKey = `${latest?.id}:${latest?.finishedAt?.getTime()}`;
    const key = `${runKey}:${floor}:${Math.floor(now / recalibrateEveryMs)}`;
    const cached = this.cache.get(connectionId);
    if (cached?.key === key) return cached.ms;
    const runs = this.deps.snapshots
      .runsSince(connectionId, new Date(now - lookbackMs))
      .map((run) => ({ startedAt: run.startedAt.getTime(), outcome: run.outcome }));
    const ms = calibratedIntervalMs(runs, floor);
    this.cache.set(connectionId, { key, ms });
    return ms;
  }

  /** The interval when calibration set it at least a minute above the owner's, else null. */
  slowedIntervalMs(connectionId: string): number | null {
    const ms = this.intervalMs(connectionId);
    return ms - this.deps.floorMs() >= minuteMs ? ms : null;
  }

  /** Drop the results of connections that no longer exist. */
  forgetExcept(connectionIds: ReadonlySet<string>): void {
    for (const id of this.cache.keys()) if (!connectionIds.has(id)) this.cache.delete(id);
  }
}
