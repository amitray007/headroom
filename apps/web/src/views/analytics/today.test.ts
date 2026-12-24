import { describe, expect, test } from "bun:test";

import { midnightOf } from "./format.ts";
import { seriesOf, type Weekly } from "./test-series.ts";
import { learningOf, todayHeadline, todayOf } from "./today.ts";

const hour = 3_600_000;
/** A Tuesday, 15:00 local time. */
const now = new Date(2026, 9, 20, 15).getTime();
const midnight = new Date(2026, 9, 20).getTime();
/** The weekly window began on Sunday at midnight. */
const start = new Date(2026, 9, 18).getTime();

/** An account that uses `usual` points of its limit an hour, and `today` points an hour since midnight. */
function steady(id: string, usual: number, today: number, weeks = 4): Weekly {
  return {
    id,
    start,
    weeks,
    usedAt: (at, from) =>
      ((Math.min(at, midnight) - from) / hour) * usual +
      (Math.max(0, at - midnight) / hour) * today,
  };
}

describe("today against a usual day", () => {
  test("compares the same span of the day, not the whole day", () => {
    const [use] = todayOf(seriesOf(now, steady("a", 0.4, 0.4))).uses;
    // 15 hours at 0.4 points, today and on every earlier weekday.
    expect(use?.today).toBeCloseTo(6, 1);
    expect(use?.usual).toBeCloseTo(6, 1);
    expect(use?.mood).toBe("usual");
  });

  test("calls out days well over or under the usual, before the ones that match", () => {
    const today = todayOf(
      seriesOf(now, steady("same", 0.4, 0.4), steady("busy", 0.4, 1.2), steady("quiet", 0.4, 0)),
    );
    expect(today.uses.map((use) => [use.account.id, use.mood])).toEqual([
      ["busy", "busier"],
      ["quiet", "quieter"],
      ["same", "usual"],
    ]);
    expect(todayHeadline(today)).toBe("1 busier, 1 quieter than usual");
  });

  test("ignores a large ratio on a tiny amount", () => {
    const today = todayOf(seriesOf(now, steady("small", 0.02, 0.1)));
    expect(today.uses.map((use) => use.mood)).toEqual(["usual"]);
    expect(todayHeadline(today)).toBe("Today is as usual");
  });

  test("leaves locked days out of the usual", () => {
    // Runs out on Wednesday of every week; Thursday and Friday sat locked at no use.
    const today = todayOf(seriesOf(now, steady("a", 1.2, 1.2)));
    expect(today.uses[0]?.usual).toBeCloseTo(18, 0);
  });

  test("compares only the hours today has read, so an outage is not a quiet morning", () => {
    const series = seriesOf(now, steady("a", 1, 1));
    const offUntilNoon = (value: number | null, slot: number) => {
      const at = series.from + slot * hour;
      return at >= midnight && at < midnight + 12 * hour ? null : value;
    };
    const [account] = series.accounts;
    if (account === undefined) throw new Error("no account");
    const gapped = { ...account, hourly: account.hourly.map(offUntilNoon) };
    const [use] = todayOf({ ...series, accounts: [gapped] }).uses;
    expect(use?.today).toBeCloseTo(3, 1);
    expect(use?.usual).toBeCloseTo(3, 1);
    expect(use?.mood).toBe("usual");
  });

  test("says nothing without enough comparable days", () => {
    const today = todayOf(seriesOf(now, steady("new", 0.4, 0.4, 0)));
    expect(today.uses).toEqual([]);
    expect(todayHeadline(today)).toBe("Not enough history yet");
  });
});

test("an account with no readings has learned no day", () => {
  const series = seriesOf(now, steady("a", 1, 1));
  const [account] = series.accounts;
  const silent = { ...account!, hourly: account!.hourly.map(() => null) };
  expect(learningOf({ ...series, accounts: [silent] }).map((item) => item.days)).toEqual([0]);
});

test("the same hours every day read as usual, minutes into an hour", () => {
  const at = new Date(2026, 9, 21, 14, 59).getTime();
  const series = seriesOf(at, {
    id: "steady",
    start: midnightOf(at, -2),
    weeks: 4,
    // One point an hour from 08:00 to 20:00, every day.
    usedAt: (time, from) => {
      let used = 0;
      for (let began = from; began <= time; began += hour) {
        const clock = new Date(began).getHours();
        if (clock >= 8 && clock < 20) used += 1;
      }
      return used;
    },
  });
  const [use] = todayOf(series).uses;
  expect(use?.today).toBeCloseTo(7, 5);
  expect(use?.usual).toBeCloseTo(7, 1);
});
