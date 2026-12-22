import { buildAnalytics } from "@headroom/view-model/analytics";
import type { History } from "@headroom/view-model/history";
import type { OverviewConnection } from "@headroom/view-model/overview";
import { accountWithHistory } from "@headroom/view-model/test-fixtures";

import { buildSeries, type Series } from "./series.ts";

/** Builds a real `Series` for tests from synthetic weekly limits, through the same code the page uses. */

const hour = 3_600_000;
const week = 7 * 24 * hour;

export interface Weekly {
  readonly id: string;
  readonly provider?: OverviewConnection["provider"];
  readonly plan?: string;
  readonly state?: OverviewConnection["state"];
  /** When the current weekly window began. */
  readonly start: number;
  /** Weekly windows to fill before the current one. */
  readonly weeks?: number;
  /** Percent of the limit used by the end of the hour that starts at `at`, in the window that began at `start`. */
  readonly usedAt: (at: number, start: number) => number;
}

function readingsOf(limit: Weekly, now: number): [number, number][] {
  const first = limit.start - (limit.weeks ?? 0) * week;
  const points: [number, number][] = [];
  for (let start = first; start <= now; start += week)
    for (let at = start; at < start + week && at <= now; at += hour)
      points.push([at, Math.min(100, limit.usedAt(at, start))]);
  return points;
}

export function seriesOf(now: number, ...limits: readonly Weekly[]): Series {
  const built = limits.map((limit) => {
    const points = readingsOf(limit, now);
    const windows = Array.from({ length: (limit.weeks ?? 0) + 1 }, (_, back) => {
      const start = limit.start - back * week;
      return { start, end: start + week };
    });
    const { account, history } = accountWithHistory({
      id: limit.id,
      scope: "window:604800s",
      key: "weekly",
      used: points.at(-1)?.[1] ?? 0,
      resetsAt: limit.start + week,
      points,
      windows,
    });
    const connection: OverviewConnection = {
      ...account,
      provider: limit.provider ?? account.provider,
      plan: limit.plan ?? null,
      state: limit.state ?? account.state,
      name: limit.id,
    };
    return { connection, history };
  });
  const history: History = {
    from: 0,
    to: now,
    bucketMs: hour,
    retentionDays: 90,
    connections: built.flatMap((entry) => entry.history.connections),
  };
  const connections = built.map((entry) => entry.connection);
  return buildSeries(buildAnalytics(connections, history, now, 90, new Map()), now);
}
