import { describe, expect, test } from "bun:test";

import { forecastHeadline, forecastsOf, runOutText } from "./forecast.ts";
import { day, hour } from "./format.ts";
import { lockedDaysOf } from "./patterns.ts";
import { roomOf } from "./room.ts";
import { seriesOf } from "./test-series.ts";

const now = new Date(2026, 9, 21, 14, 30).getTime();

describe("an account that used its whole limit early in the week", () => {
  // Eight hours into a week is too early for a pace, but nothing is left all the same.
  const start = now - 8 * hour;
  const series = seriesOf(now, {
    id: "full",
    start,
    usedAt: (at) => Math.min(100, ((at - start) / hour) * 20),
  });

  test("counts as run out, not as too early to forecast", () => {
    const forecasts = forecastsOf(series);
    expect(forecasts.map((forecast) => runOutText(forecast, now))).toEqual(["At the limit"]);
    expect(forecastHeadline(forecasts)).toBe("1 account runs out before reset");
  });

  test("its chart has nothing left now", () => {
    expect(roomOf(series)[0]?.lines[0]?.runsOut).toBe(now);
  });

  test("the lock shows on today's square", () => {
    const [account] = series.accounts;
    if (account === undefined) throw new Error("no account");
    expect(lockedDaysOf(series, account).at(-1)?.hours).toBeGreaterThan(0);
  });
});

test("a limit reached within this hour is locked now", () => {
  const start = now - 4 * day;
  const series = seriesOf(now, {
    id: "just-now",
    start,
    usedAt: (at) => (at >= now - hour ? 100 : 60),
  });
  expect(series.accounts[0]?.locked.at(-1)).toBe(true);
});

test("a full account whose week has ended is not called at the limit", () => {
  const series = seriesOf(now, {
    id: "paused",
    state: "paused",
    start: now - 9 * day,
    usedAt: () => 100,
  });
  const [forecast] = forecastsOf(series);
  if (forecast === undefined) throw new Error("no forecast");
  expect(runOutText(forecast, now)).toBeNull();
  expect(forecast.note).toBe("Reconnect to forecast");
});
