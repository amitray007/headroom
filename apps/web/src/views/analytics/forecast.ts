import { shortDate } from "@headroom/view-model/time";

import { day, stampOf } from "./format.ts";
import type { AccountSeries, Series } from "./series.ts";

/** One account's forecast, from its main limit, if the pace since its window began holds. */
export interface Forecast {
  readonly account: AccountSeries;
  readonly used: number;
  readonly end: number;
  /** Percent of the limit expected to be used at the reset; null when there is no forecast. */
  readonly projected: number | null;
  /** When it runs out, or ran out, before its reset; null when it lasts, or when there is no forecast. */
  readonly runsOut: number | null;
  /** Why there is no forecast, or null. */
  readonly note: string | null;
}

/** Whether the account has a reading that describes now: signed in, fresh, and in a window still running. */
export function isReadable(account: AccountSeries, now: number): boolean {
  const { inactive, stale, primary } = account.story;
  return !inactive && !stale && primary.end > now;
}

export function forecastOf(account: AccountSeries, now: number): Forecast {
  const limit = account.story.primary;
  const readable = isReadable(account, now);
  const projected = readable ? limit.projectedAtReset : null;
  const runsOut = readable ? limit.runsOutAt : null;
  return {
    account,
    used: limit.used,
    end: limit.end,
    projected,
    runsOut,
    note: account.story.inactive
      ? "Reconnect to forecast"
      : !readable
        ? "No current reading"
        : projected === null && runsOut === null
          ? "Too early to forecast"
          : null,
  };
}

/** Soonest run-out first, then the highest projection; accounts with no forecast last. */
function byUrgency(a: Forecast, b: Forecast): number {
  if (a.note !== null || b.note !== null) return Number(a.note !== null) - Number(b.note !== null);
  if (a.runsOut !== null || b.runsOut !== null)
    return (a.runsOut ?? Number.POSITIVE_INFINITY) - (b.runsOut ?? Number.POSITIVE_INFINITY);
  return (b.projected ?? 0) - (a.projected ?? 0);
}

export function forecastsOf(series: Series): Forecast[] {
  return series.accounts.map((account) => forecastOf(account, series.now)).toSorted(byUrgency);
}

/** "Runs out Wed 12:27", "At the limit", or null when the account lasts to its reset. */
export function runOutText(forecast: Forecast, now: number): string | null {
  const at = forecast.runsOut;
  if (at === null) return null;
  if (forecast.used >= 100) return "At the limit";
  // Past six days the hour adds nothing.
  return `Runs out ${at - now >= 6 * day ? shortDate(at).replace(" ", "\u00a0") : stampOf(at, now)}`;
}

/** The Forecast section's answer, for its selector card. */
export function forecastHeadline(forecasts: readonly Forecast[]): string {
  const known = forecasts.filter((forecast) => forecast.note === null);
  if (known.length === 0) {
    const notes = new Set(forecasts.map((forecast) => forecast.note));
    return (notes.size === 1 ? forecasts[0]?.note : null) ?? "Too early to forecast";
  }
  const out = known.filter((forecast) => forecast.runsOut !== null).length;
  if (out === 0) return "Nothing runs out before reset";
  return `${out} ${out === 1 ? "account runs" : "accounts run"} out before reset`;
}
