import { describe, expect, test } from "bun:test";

import type { OverviewConnection } from "../../api.ts";
import { connection, metric, percent } from "@headroom/view-model/test-fixtures";
import {
  balanceKey,
  columnLeft,
  columnsOf,
  slotOf,
  defaultSort,
  driversOf,
  limitingName,
  nextSort,
  pickBest,
  rowOf,
  sortRows,
} from "./compare-model.ts";

const reset = Date.UTC(2025, 9, 2, 12, 0);

function claude(
  id: string,
  name: string,
  session: number | null,
  weekly: number,
  over: Partial<OverviewConnection> = {},
): OverviewConnection {
  return connection("claude", {
    id,
    name,
    metrics: [
      session === null
        ? metric("five_hour", { scope: "window:18000s" })
        : percent("five_hour", session, { scope: "window:18000s", resetsAt: reset }),
      percent("seven_day", weekly, { scope: "window:604800s", resetsAt: reset }),
    ],
    ...over,
  });
}

const rows = [
  rowOf(claude("a", "Alpha", 12, 34), 0),
  rowOf(claude("b", "Bravo", 80, 10), 0),
  rowOf(claude("c", "Charlie", 5, 5, { state: "paused" }), 0),
];

describe("pickBest", () => {
  test("leaves out an account that keeps failing, however much room its old reading shows", () => {
    const failing = claude("f", "Failing", 0, 0, {
      latestRun: {
        startedAt: 1,
        finishedAt: 2,
        outcome: "provider_unavailable",
        retryAfter: null,
        error: null,
        failureStreak: 2,
      },
    });
    const mixed = [rowOf(failing, 0), rowOf(claude("a", "Alpha", 50, 50), 0)];
    expect(pickBest(mixed)).toMatchObject({ counted: 1, outOfDate: 1 });
    expect(pickBest(mixed).best?.connection.id).toBe("a");
    expect(sortRows(mixed, defaultSort).map((row) => row.connection.id)).toEqual(["a", "f"]);
  });

  test("takes the active account with the most room", () => {
    const pick = pickBest(rows);
    expect(pick.best?.connection.id).toBe("a");
    expect(pick.next?.connection.id).toBe("b");
    expect(pick.counted).toBe(2);
    expect(pick.outOfDate).toBe(1);
  });

  test("never recommends an inactive account, even the roomiest", () => {
    const only = [rowOf(claude("c", "Charlie", 0, 0, { state: "reconnect_required" }), 0)];
    expect(pickBest(only).best).toBeNull();
  });

  test("an account with no known room is not ranked", () => {
    const unknown = rowOf(connection("claude", { id: "u", metrics: [] }), 0);
    expect(pickBest([unknown]).best).toBeNull();
    expect(pickBest([unknown, rows[1]!]).best?.connection.id).toBe("b");
  });

  test("a session that has not started counts as full", () => {
    const fresh = rowOf(claude("n", "Fresh", null, 40), 0);
    expect(fresh.room.left).toBe(60);
    expect(pickBest([rows[1]!, fresh]).best?.connection.id).toBe("n");
  });

  test("a tie keeps the saved order", () => {
    const x = rowOf(claude("x", "X", 50, 50), 0);
    const y = rowOf(claude("y", "Y", 50, 50), 0);
    expect(pickBest([x, y]).best?.connection.id).toBe("x");
  });
});

describe("sortRows", () => {
  test("room descending by default, inactive last", () => {
    expect(sortRows(rows, defaultSort).map((row) => row.name)).toEqual([
      "Alpha",
      "Bravo",
      "Charlie",
    ]);
  });

  test("inactive stay last in either direction", () => {
    const asc = sortRows(rows, { key: "room", dir: "asc" }).map((row) => row.name);
    expect(asc).toEqual(["Bravo", "Alpha", "Charlie"]);
  });

  test("by a window column, unknown sorts last", () => {
    const blank = rowOf(connection("claude", { id: "u", name: "Blank", metrics: [] }), 0);
    const sorted = sortRows([blank, ...rows], { key: "Session|5 hours", dir: "desc" });
    expect(sorted.map((row) => row.name)).toEqual(["Alpha", "Bravo", "Blank", "Charlie"]);
    const asc = sortRows([blank, ...rows], { key: "Session|5 hours", dir: "asc" });
    expect(asc.map((row) => row.name)).toEqual(["Bravo", "Alpha", "Blank", "Charlie"]);
  });

  test("by name, A to Z then Z to A", () => {
    const sort = nextSort(defaultSort, "name");
    expect(sort).toEqual({ key: "name", dir: "asc" });
    expect(sortRows(rows, sort).map((row) => row.name)).toEqual(["Alpha", "Bravo", "Charlie"]);
    const flipped = nextSort(sort, "name");
    expect(sortRows(rows, flipped).map((row) => row.name)).toEqual(["Bravo", "Alpha", "Charlie"]);
  });

  test("a new column starts descending, the same column flips", () => {
    expect(nextSort(defaultSort, "five_hour")).toEqual({ key: "five_hour", dir: "desc" });
    expect(nextSort(defaultSort, "room")).toEqual({ key: "room", dir: "asc" });
  });
});

describe("columns and drivers", () => {
  test("session first, then the rest in first-seen order", () => {
    const extra = rowOf(
      connection("claude", {
        id: "m",
        metrics: [
          percent("seven_day", 10, { scope: "window:604800s" }),
          percent("limits.fable", 20, { scope: "window:604800s" }),
          percent("five_hour", 5, { scope: "window:18000s" }),
        ],
      }),
      0,
    );
    const keys = columnsOf([extra, ...rows]).map((column) => column.key);
    expect(keys).toEqual(["Session|5 hours", "Weekly|all models", "Weekly|fable"]);
    expect(extra.windows.map(slotOf)).toContain("Weekly|fable");
  });

  test("a weekly limit in the slot another plan uses for its session joins the weekly column", () => {
    // Codex reports a Pro account's only limit, weekly, as its primary window: Plus uses that slot for 5 hours.
    const plus = rowOf(
      connection("codex", {
        id: "plus",
        metrics: [
          percent("rate_limit.primary_window", 40, { scope: "window:18000s" }),
          percent("rate_limit.secondary_window", 60, { scope: "window:604800s" }),
        ],
      }),
      0,
    );
    const pro = rowOf(
      connection("codex", {
        id: "pro",
        metrics: [percent("rate_limit.primary_window", 30, { scope: "window:604800s" })],
      }),
      0,
    );
    const columns = columnsOf([plus, pro]);
    expect(columns).toHaveLength(2);
    const [session, weekly] = columns;
    expect(columnLeft(pro, session?.key ?? "")).toBeNull();
    expect(columnLeft(pro, weekly?.key ?? "")).toBe(70);
    expect(columnLeft(plus, weekly?.key ?? "")).toBe(40);
  });

  test("a model window is a chip only when it limits", () => {
    const calm = rowOf(
      connection("claude", {
        metrics: [
          percent("five_hour", 10, { scope: "window:18000s" }),
          percent("seven_day", 20, { scope: "window:604800s" }),
          percent("limits.fable", 5, { scope: "window:604800s" }),
        ],
      }),
      0,
    );
    expect(driversOf(calm.room).map((driver) => driver.ref.key)).toEqual([
      "five_hour",
      "seven_day",
    ]);
    const tight = rowOf(
      connection("claude", {
        metrics: [
          percent("five_hour", 10, { scope: "window:18000s" }),
          percent("seven_day", 20, { scope: "window:604800s" }),
          percent("limits.fable", 95, { scope: "window:604800s" }),
        ],
      }),
      0,
    );
    const drivers = driversOf(tight.room);
    expect(drivers.map((driver) => driver.name)).toEqual(["Session", "Weekly", "Weekly (fable)"]);
    expect(drivers.filter((driver) => driver.limiting).map((driver) => driver.ref.key)).toEqual([
      "limits.fable",
    ]);
    expect(limitingName(tight.room)).toBe("Weekly (fable)");
  });
});

const gateway = (id: string, left: number, spent: number): OverviewConnection =>
  connection("vercel_ai_gateway", {
    id,
    metrics: [
      metric(balanceKey, {
        kind: "credits",
        scope: "account",
        unit: "credits",
        valueNum: left,
        valueText: String(left),
      }),
      metric("credits.total_used", {
        kind: "credits",
        scope: "account",
        unit: "credits",
        valueNum: spent,
        valueText: String(spent),
      }),
    ],
  });

describe("balances", () => {
  test("room is the balance as a share of everything granted", () => {
    const row = rowOf(gateway("g1", 3, 7), 0);
    expect(row.room).toMatchObject({ left: 30, unit: "percent" });
    expect(row.balance).toMatchObject({ value: 3, total: 10 });
    expect(columnLeft(row, balanceKey)).toBe(30);
    expect(columnsOf([row]).map((column) => column.label)).toEqual(["Credit Balance"]);
  });

  test("the roomier balance wins", () => {
    const pick = pickBest([rowOf(gateway("g1", 3, 7), 0), rowOf(gateway("g2", 9, 1), 0)]);
    expect(pick.best?.connection.id).toBe("g2");
  });
});
