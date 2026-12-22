import { hour, midnightOf } from "./format.ts";
import type { AccountSeries, Series } from "./series.ts";

export interface LockedDay {
  /** Local midnight. */
  readonly at: number;
  readonly hours: number;
  /** False when no reading covers the day. */
  readonly known: boolean;
}

export const patternDays = 30;

/** The last 30 calendar days, today last, with the hours an account sat locked at its limit in each. */
export function lockedDaysOf(series: Series, account: AccountSeries): LockedDay[] {
  return Array.from({ length: patternDays }, (_, index) => {
    const at = midnightOf(series.now, index - patternDays + 1);
    const first = Math.max(0, Math.round((at - series.from) / hour));
    const last = Math.max(0, Math.round((midnightOf(at, 1) - series.from) / hour));
    const hours = account.locked.slice(first, last).filter(Boolean).length;
    const known = hours > 0 || account.hourly.slice(first, last).some((value) => value !== null);
    return { at, hours, known };
  });
}

/**
 * The average for each hour of a weekday; null where no reading covers it. Every account in view: accounts active,
 * a count. One account: points of its own limit used in the hour.
 */
export function weekdayHoursOf(series: Series): (number | null)[] {
  const only = series.accounts.length === 1 ? series.accounts[0] : undefined;
  const sums = Array.from({ length: 24 }, () => 0);
  const counts = Array.from({ length: 24 }, () => 0);
  series.active.forEach((active, slot) => {
    const at = series.from + slot * hour;
    const date = new Date(at);
    if (at > series.now || date.getDay() === 0 || date.getDay() === 6) return;
    if (!series.accounts.some((account) => (account.hourly[slot] ?? null) !== null)) return;
    const clock = date.getHours();
    sums[clock] = (sums[clock] ?? 0) + (only === undefined ? active : (only.hourly[slot] ?? 0));
    counts[clock] = (counts[clock] ?? 0) + 1;
  });
  return sums.map((sum, clock) => {
    const count = counts[clock] ?? 0;
    return count === 0 ? null : sum / count;
  });
}

/** Hours in the busiest band. */
export const bandHours = 3;

/** The first hour of the busiest three in a row; null when no hour has any use. */
export function busiestHour(hours: readonly (number | null)[]): number | null {
  let best: number | null = null;
  let most = 0;
  for (let start = 0; start + bandHours <= hours.length; start += 1) {
    const total = hours
      .slice(start, start + bandHours)
      .reduce<number>((sum, value) => sum + (value ?? 0), 0);
    if (total > most) {
      most = total;
      best = start;
    }
  }
  return best;
}
