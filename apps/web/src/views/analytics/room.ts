import { isReadable } from "./forecast.ts";
import { hour, midnightOf } from "./format.ts";
import { nextDays } from "./sections.ts";
import { usedAt, type AccountSeries, type Series } from "./series.ts";

/**
 * Room left in each account's limit for the Forecast charts: the last days as read, then the coming days if the pace
 * holds, refilled at each reset. Every account has its own chart, so plans of different sizes are never combined.
 */

const pastDays = 4;

export interface Point {
  readonly at: number;
  /** Percent of the limit left; null when a reading is missing. */
  readonly left: number | null;
}

export interface Room {
  readonly account: AccountSeries;
  /** Percent left now, or at the last reading; null once the reset has passed, since that reading is of an old window. */
  readonly left: number | null;
  /** Percent of the limit used per day; null without a forecast. */
  readonly perDay: number | null;
  readonly past: readonly Point[];
  /** Empty without a forecast. */
  readonly next: readonly Point[];
}

const leftOf = (used: number): number => 100 - Math.min(100, used);

function pastOf(series: Series, account: AccountSeries): Point[] {
  const { now } = series;
  const points: Point[] = [];
  for (let at = midnightOf(now, -pastDays); at < now; at += hour) {
    const used = usedAt(account, at);
    points.push({ at, left: used === null ? null : leftOf(used) });
  }
  if (isReadable(account, now)) points.push({ at: now, left: leftOf(account.story.primary.used) });
  return points;
}

/** The end of the charts: midnight after the last day ahead. */
export const horizonOf = (now: number): number => midnightOf(now, nextDays + 1);

/** The coming days at `perHour` points: down to nothing, then full again at each reset. */
function nextOf(account: AccountSeries, now: number, perHour: number): Point[] {
  const { start, end, used } = account.story.primary;
  const until = horizonOf(now);
  const length = Math.max(hour, end - start);
  const points: Point[] = [];
  let at = now;
  let left = leftOf(used);
  for (let reset = end; at < until; reset += length) {
    const stop = Math.min(until, reset);
    points.push({ at, left });
    // A point where it empties, so the line names the same time as the account's own forecast.
    const dry = perHour > 0 ? at + (left / perHour) * hour : Number.POSITIVE_INFINITY;
    if (left > 0 && dry < stop) points.push({ at: dry, left: 0 });
    points.push({ at: stop, left: dry < stop ? 0 : left - (perHour * (stop - at)) / hour });
    at = stop;
    left = 100;
  }
  return points;
}

/** The room of every account in view; accounts of one provider sit together, in the page's order. */
export function roomsOf(series: Series): Room[] {
  const providers = [...new Set(series.accounts.map((account) => account.story.provider))];
  return providers.flatMap((provider) =>
    series.accounts
      .filter((account) => account.story.provider === provider)
      .map((account): Room => {
        const { used, start, end, projectedAtReset } = account.story.primary;
        const { now } = series;
        const known = isReadable(account, now) && projectedAtReset !== null;
        // The pace since the window began, the rule the account's forecast uses, so the two agree.
        const perHour = known ? (Math.min(100, used) * hour) / (now - start) : null;
        return {
          account,
          left: end > now ? leftOf(used) : null,
          perDay: perHour === null ? null : perHour * 24,
          past: pastOf(series, account),
          next: perHour === null ? [] : nextOf(account, now, perHour),
        };
      }),
  );
}

/** Percent left at an instant ahead, between the points of a forecast. */
export function expectedAt(points: readonly Point[], at: number): number | null {
  const index = points.findLastIndex((point) => point.at <= at);
  const before = points[index];
  const after = points[index + 1];
  if (before === undefined || before.left === null) return null;
  if (after === undefined || after.left === null || after.at === before.at) return before.left;
  return before.left + ((after.left - before.left) * (at - before.at)) / (after.at - before.at);
}

export interface Span {
  readonly from: number;
  readonly to: number;
}

/** The stretches of a forecast with nothing left. */
export function drySpans(points: readonly Point[]): Span[] {
  return points.flatMap((point, index) => {
    const before = points[index - 1];
    return before?.left === 0 && point.left === 0 && point.at > before.at
      ? [{ from: before.at, to: point.at }]
      : [];
  });
}
