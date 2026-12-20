import type { SyncRunOutcome } from "@headroom/core";

/** One collection attempt, as calibration reads it. */
export interface RunSample {
  readonly startedAt: number;
  readonly outcome: SyncRunOutcome | null;
}

const minuteMs = 60_000;

/** Runs older than this are forgotten, so an account tries faster refreshes again after a week. */
export const calibrationLookbackMs = 7 * 24 * 60 * minuteMs;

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
