import { describe, expect, test } from "bun:test";

import type { SyncRunOutcome } from "@headroom/core";

import { calibratedIntervalMs, RefreshCalibration, type RunSample } from "./refresh-calibration.ts";

const min = 60_000;
const floor = 15 * min;

/** Runs that each start `spacingMin` minutes after the one before. */
function runs(...steps: [spacingMin: number, outcome: SyncRunOutcome | null][]): RunSample[] {
  let at = 0;
  return steps.map(([spacingMin, outcome]) => {
    at += spacingMin * min;
    return { startedAt: at, outcome };
  });
}

const successes = (count: number, spacingMin = 15): [number, SyncRunOutcome][] =>
  Array.from({ length: count }, () => [spacingMin, "succeeded"]);

describe("calibratedIntervalMs", () => {
  test("an account that is never slowed down keeps the owner's interval", () => {
    expect(calibratedIntervalMs([], floor)).toBe(floor);
    expect(calibratedIntervalMs(runs(...successes(40)), floor)).toBe(floor);
  });

  test("a slow-down doubles the interval", () => {
    expect(calibratedIntervalMs(runs([15, "succeeded"], [15, "rate_limited"]), floor)).toBe(
      30 * min,
    );
  });

  test("a slow-down after a short manual refresh still doubles the interval, not the spacing", () => {
    expect(calibratedIntervalMs(runs([15, "succeeded"], [1, "rate_limited"]), floor)).toBe(
      30 * min,
    );
  });

  test("a slow-down after a long gap does not hold the account at long intervals", () => {
    const history = runs([2, "succeeded"], [480, "rate_limited"], ...successes(60, 4));
    // 1.25 times the 2-minute interval, not the 8-hour gap.
    expect(calibratedIntervalMs(history, 2 * min)).toBe(2.5 * min);
  });

  test("six successes in a row take 15 percent off; five do not", () => {
    const slowed: [number, SyncRunOutcome][] = [
      [15, "succeeded"],
      [15, "rate_limited"],
    ];
    expect(calibratedIntervalMs(runs(...slowed, ...successes(5, 30)), floor)).toBe(30 * min);
    expect(calibratedIntervalMs(runs(...slowed, ...successes(6, 30)), floor)).toBe(25.5 * min);
  });

  test("it never comes back down to the spacing that was slowed down", () => {
    const history = runs([15, "succeeded"], [15, "rate_limited"], ...successes(60, 20));
    // 1.25 times the 15 minutes that were slowed down.
    expect(calibratedIntervalMs(history, floor)).toBe(18.75 * min);
  });

  test("a slow-down resets the run of successes", () => {
    const history = runs(
      [15, "rate_limited"],
      ...successes(5, 30),
      [30, "rate_limited"],
      ...successes(5, 60),
    );
    expect(calibratedIntervalMs(history, floor)).toBe(60 * min);
  });

  test("the interval stops at one hour, or at the owner's interval when that is longer", () => {
    const history = runs([15, "rate_limited"], [30, "rate_limited"], [60, "rate_limited"]);
    expect(calibratedIntervalMs(history, floor)).toBe(60 * min);
    expect(calibratedIntervalMs(runs([90, "rate_limited"]), 90 * min)).toBe(90 * min);
  });

  test("other failures and open runs neither slow it down nor count as successes", () => {
    const others: [number, SyncRunOutcome | null][] = [
      [15, "rate_limited"],
      ...successes(5, 30),
      [30, "provider_unavailable"],
      [30, "authentication_failed"],
      [30, null],
    ];
    expect(calibratedIntervalMs(runs(...others), floor)).toBe(30 * min);
    expect(calibratedIntervalMs(runs(...others, [30, "partial"]), floor)).toBe(25.5 * min);
  });
});

describe("RefreshCalibration.slowedIntervalMs", () => {
  test("follows the newest run once it finishes, and stays null on the owner's interval", () => {
    const run = { id: "r1", startedAt: new Date(0), finishedAt: null as Date | null };
    let outcome: SyncRunOutcome | null = null;
    const calibration = new RefreshCalibration({
      snapshots: {
        latestRun: () => ({
          ...run,
          connectionId: "a",
          outcome,
          retryAfter: null,
          sanitizedError: null,
        }),
        runsSince: () => [{ startedAt: run.startedAt, outcome }],
      },
      floorMs: () => floor,
      now: () => new Date(0),
    });
    expect(calibration.slowedIntervalMs("a")).toBeNull();
    run.finishedAt = new Date(1000);
    outcome = "rate_limited";
    expect(calibration.slowedIntervalMs("a")).toBe(30 * min);
  });
});
