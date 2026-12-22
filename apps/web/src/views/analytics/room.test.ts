import { describe, expect, test } from "bun:test";

import { drySpans, roomOf, sizeNote } from "./room.ts";
import { seriesOf, type Weekly } from "./test-series.ts";

const hour = 3_600_000;
const day = 24 * hour;
const now = new Date(2026, 9, 20, 12).getTime();

/** A weekly limit that began `days` days ago and filled in a straight line to `used` percent now. */
function limit(id: string, used: number, days: number, over: Partial<Weekly> = {}): Weekly {
  const start = now - days * day;
  return { id, start, usedAt: (at) => (used * (at - start)) / (now - start), ...over };
}

describe("room left per provider", () => {
  test("weights accounts by plan size", () => {
    const [claude] = roomOf(
      seriesOf(now, limit("a", 40, 4, { plan: "max" }), limit("b", 100, 4, { plan: "pro" })),
    );
    // Five parts at 60 % left and one part at 0 %.
    expect(claude?.lines.map((line) => line.left)).toEqual([50]);
    expect(claude === undefined ? null : sizeNote(claude)).toBe("Max = 5x");
  });

  test("keeps a line per account when a plan's size is unknown", () => {
    const [grok] = roomOf(
      seriesOf(
        now,
        limit("a", 20, 4, { provider: "grok", plan: "SuperGrok" }),
        limit("b", 70, 4, { provider: "grok", plan: "SuperGrok Heavy" }),
      ),
    );
    expect(grok?.lines.map((line) => Math.round(line.left))).toEqual([80, 30]);
    expect(grok === undefined ? null : sizeNote(grok)).toBeNull();
  });

  test("runs out at the time the account's own forecast names, and refills at the reset", () => {
    const series = seriesOf(now, limit("a", 80, 4, { plan: "pro" }));
    const line = roomOf(series)[0]?.lines[0];
    const primary = series.accounts[0]?.story.primary;
    // 80 % in four days leaves one more day.
    expect(((line?.runsOut ?? 0) - now) / day).toBeCloseTo(1, 1);
    expect(((line?.runsOut ?? 0) - (primary?.runsOutAt ?? 0)) / hour).toBeCloseTo(0, 1);
    expect(drySpans(line?.next ?? [])[0]?.to).toBe(primary?.end ?? 0);
    expect(line?.next.some((point) => point.at === primary?.end && point.left === 100)).toBe(true);
  });

  test("moves work to the account with room before the pool runs dry", () => {
    const [claude] = roomOf(
      seriesOf(now, limit("a", 10, 4, { plan: "max" }), limit("b", 95, 4, { plan: "pro" })),
    );
    expect(claude?.lines[0]?.runsOut).toBeNull();
  });

  test("draws no expected line for a window too young to project", () => {
    const line = roomOf(seriesOf(now, limit("a", 3, 1 / 24, { plan: "pro" })))[0]?.lines[0];
    expect(line?.left).toBe(97);
    expect(line?.next).toEqual([]);
    expect(line?.perDay).toBeNull();
  });

  test("lists an account that needs a sign-in but leaves it out of the line", () => {
    const [claude] = roomOf(
      seriesOf(
        now,
        limit("a", 40, 4, { plan: "max" }),
        limit("b", 90, 4, { plan: "pro", state: "reconnect_required" }),
      ),
    );
    expect(claude?.accounts.length).toBe(2);
    expect(claude?.lines.map((line) => line.left)).toEqual([60]);
  });
});
