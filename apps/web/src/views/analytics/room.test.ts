import { describe, expect, test } from "bun:test";

import { drySpans, expectedAt, horizonOf, roomsOf } from "./room.ts";
import { seriesOf, type Weekly } from "./test-series.ts";

const hour = 3_600_000;
const day = 24 * hour;
const now = new Date(2026, 9, 20, 12).getTime();

/** A weekly limit that began `days` days ago and filled in a straight line to `used` percent now. */
function limit(id: string, used: number, days: number, over: Partial<Weekly> = {}): Weekly {
  const start = now - days * day;
  return { id, start, usedAt: (at) => (used * (at - start)) / (now - start), ...over };
}

describe("room left per account", () => {
  test("every account has its own chart, the accounts of a provider side by side", () => {
    const rooms = roomsOf(
      seriesOf(
        now,
        limit("a", 40, 4, { plan: "max" }),
        limit("b", 20, 4, { provider: "codex" }),
        limit("c", 100, 4, { plan: "team" }),
      ),
    );
    expect(rooms.map((room) => [room.account.id, room.left])).toEqual([
      ["a", 60],
      ["c", 0],
      ["b", 80],
    ]);
  });

  test("runs out at the time the account's own forecast names, and refills at the reset", () => {
    const series = seriesOf(now, limit("a", 80, 4));
    const next = roomsOf(series)[0]?.next ?? [];
    const { runsOutAt, end } = series.accounts[0]?.story.primary ?? {};
    // 80 % in four days leaves one more day.
    const [dry] = drySpans(next);
    expect(((dry?.from ?? 0) - now) / day).toBeCloseTo(1, 5);
    expect(((dry?.from ?? 0) - (runsOutAt ?? 0)) / hour).toBeCloseTo(0, 1);
    expect(dry?.to).toBe(end ?? 0);
    expect(expectedAt(next, end ?? 0)).toBe(100);
    expect(next.at(-1)?.at).toBe(horizonOf(now));
  });

  test("an account with nothing left stays empty until its reset", () => {
    const series = seriesOf(now, limit("a", 100, 4));
    const [span] = drySpans(roomsOf(series)[0]?.next ?? []);
    expect(span).toEqual({ from: now, to: now + 3 * day });
  });

  test("reads between the points of a forecast", () => {
    const next = roomsOf(seriesOf(now, limit("a", 40, 4)))[0]?.next ?? [];
    // Ten points a day.
    expect(expectedAt(next, now + 2 * day)).toBeCloseTo(40, 5);
  });

  test("draws no expected line for a window too young to project", () => {
    const [room] = roomsOf(seriesOf(now, limit("a", 3, 1 / 24)));
    expect(room?.left).toBe(97);
    expect(room?.next).toEqual([]);
    expect(room?.perDay).toBeNull();
  });

  test("an account that needs a sign-in keeps its past and gets no forecast", () => {
    const [room] = roomsOf(seriesOf(now, limit("a", 40, 4, { state: "reconnect_required" })));
    expect(room?.past.some((point) => point.left !== null)).toBe(true);
    expect(room?.past.at(-1)?.at).toBeLessThan(now);
    expect(room?.next).toEqual([]);
  });

  test("shows no figure once the reset has passed", () => {
    const start = now - 9 * day;
    const [room] = roomsOf(seriesOf(now, { id: "a", start, state: "paused", usedAt: () => 60 }));
    expect(room?.left).toBeNull();
  });
});
