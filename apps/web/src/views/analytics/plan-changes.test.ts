import { describe, expect, test } from "bun:test";

import { planChangesOf } from "./plan-changes.ts";
import { lockedDaysOf } from "./patterns.ts";
import { seriesOf, type Weekly } from "./test-series.ts";

const hour = 3_600_000;
/** A Tuesday, 15:00 local time. */
const now = new Date(2026, 9, 20, 15).getTime();
/** The weekly window began on Sunday at midnight. */
const start = new Date(2026, 9, 18).getTime();

/** Uses `rate` points of its limit an hour, around the clock. */
const flat = (id: string, rate: number, over: Partial<Weekly> = {}): Weekly => ({
  id,
  start,
  weeks: 4,
  usedAt: (at, from) => ((at - from) / hour) * rate,
  ...over,
});

/** Busy at every hour, so any hour another account sits locked counts as a working hour. */
const worker = flat("worker", 0.596, { provider: "codex" });

describe("plan changes", () => {
  test("moves blocked work to an account of the same provider that had room", () => {
    const { changes } = planChangesOf(seriesOf(now, flat("full", 1.5), flat("spare", 0.3), worker));
    expect(changes.map((change) => [change.account.id, change.kind])).toEqual([["full", "move"]]);
    expect(changes[0]?.blocked).toBeGreaterThan(8);
  });

  test("upgrades when no other account can take the work", () => {
    const series = seriesOf(
      now,
      flat("full", 1.5),
      flat("other", 0.3, { provider: "grok" }),
      worker,
    );
    const kinds = planChangesOf(series).changes.map((change) => [change.account.id, change.kind]);
    expect(kinds).toEqual([["full", "upgrade"]]);
  });

  test("still sees the other accounts when one is in view", () => {
    const series = seriesOf(now, flat("full", 1.5), flat("spare", 0.3), worker);
    const subject = series.accounts.filter((account) => account.id === "full");
    expect(planChangesOf(series, subject).changes.map((change) => change.kind)).toEqual(["move"]);
  });

  test("suggests dropping a plan that is barely used", () => {
    const { changes, keep } = planChangesOf(seriesOf(now, flat("idle", 0.05)));
    expect(changes.map((change) => change.kind)).toEqual(["cancel"]);
    expect(keep).toEqual([]);
  });
});

test("a plan with room to spare and no known price asks for the price instead of a verdict", () => {
  // A third of the limit each week, and the test accounts have no cost entered.
  const { changes, keep, open } = planChangesOf(seriesOf(now, flat("roomy", 0.2)));
  expect([changes, keep]).toEqual([[], []]);
  expect(open.map((plan) => plan.reason)).toEqual(["price"]);
});

describe("locked days", () => {
  test("counts the hours locked on each calendar day", () => {
    const series = seriesOf(now, flat("full", 1.5));
    const [account] = series.accounts;
    const days = account === undefined ? [] : lockedDaysOf(series, account);
    expect(days.length).toBe(30);
    // 100 % after 67 hours: Tuesday evening. Wednesday to Saturday are locked whole, Sunday is a new week.
    const byWeekday = new Map(
      days.slice(-10, -3).map((entry) => [new Date(entry.at).getDay(), entry.hours]),
    );
    expect(byWeekday.get(4)).toBe(24);
    expect(byWeekday.get(0)).toBe(0);
    expect(byWeekday.get(1)).toBe(0);
  });
});
