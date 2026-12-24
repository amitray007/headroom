import { hour, isWeekend, midnightOf, plural } from "./format.ts";
import type { AccountSeries, Series } from "./series.ts";

/** How an account's day so far compares with its usual day. */
type Mood = "busier" | "quieter" | "usual";

export interface DayUse {
  readonly account: AccountSeries;
  /** Points of the account's own limit used since midnight. */
  readonly today: number;
  /** The median of earlier weekdays (or weekend days, on a weekend) up to the same time of day. */
  readonly usual: number;
  readonly mood: Mood;
}

/** Comparable days an account needs before its day is called usual or not. */
export const minDays = 4;
/** A gap under this many points of the limit never stands out, however large the ratio. */
const minGap = 3;
const busierRatio = 1.5;
const quieterRatio = 0.5;

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const high = sorted[mid] ?? 0;
  return sorted.length % 2 === 1 ? high : ((sorted[mid - 1] ?? 0) + high) / 2;
}

/** The slot of the hour that starts `passed` after a day's midnight. */
const slotOf = (series: Series, midnight: number, passed: number): number =>
  Math.floor((midnight + passed - series.from) / hour);

/** The hours of today that have begun, as time passed since midnight. */
function hoursSoFar(series: Series): number[] {
  const passed = series.now - midnightOf(series.now);
  return Array.from({ length: Math.ceil(passed / hour) }, (_, index) => index * hour);
}

/** The hours of today that have a reading. */
function readHours(series: Series, account: AccountSeries): number[] {
  const midnight = midnightOf(series.now);
  return hoursSoFar(series).filter(
    (passed) => (account.hourly[slotOf(series, midnight, passed)] ?? null) !== null,
  );
}

/**
 * Points used in `hours` of a day, up to `span` after its midnight. Null when one is unknown or the account sat
 * locked: neither says how much the owner would have used.
 */
function usedIn(
  series: Series,
  account: AccountSeries,
  midnight: number,
  hours: readonly number[],
  span: number,
): number | null {
  let total = 0;
  for (const passed of hours) {
    const slot = slotOf(series, midnight, passed);
    const value = account.hourly[slot] ?? null;
    if (value === null || account.locked[slot] === true) return null;
    total += value * Math.min(1, (span - passed) / hour);
  }
  return total;
}

function moodOf(today: number, usual: number): Mood {
  if (today - usual >= minGap && today >= usual * busierRatio) return "busier";
  if (usual - today >= minGap && today <= usual * quieterRatio) return "quieter";
  return "usual";
}

/** What an account used in these hours on each earlier comparable day that knows them all, latest first. */
function pastDaysOf(series: Series, account: AccountSeries, hours: readonly number[]): number[] {
  const midnight = midnightOf(series.now);
  const past: number[] = [];
  for (let back = 1; midnightOf(series.now, -back) >= series.from; back += 1) {
    const start = midnightOf(series.now, -back);
    if (isWeekend(start) !== isWeekend(midnight)) continue;
    const used = usedIn(series, account, start, hours, series.now - midnight);
    if (used !== null) past.push(used);
  }
  return past;
}

const isLive = ({ story }: AccountSeries): boolean => !story.inactive && !story.stale;

/**
 * One account's day against its usual one, over the hours today has read: a missing hour is not an idle one. Null
 * when today has no reading or too few past days compare.
 */
function dayUseOf(series: Series, account: AccountSeries): DayUse | null {
  if (!isLive(account)) return null;
  const hours = readHours(series, account);
  if (hours.length === 0) return null;
  const midnight = midnightOf(series.now);
  const today = hours.reduce(
    (sum, passed) => sum + (account.hourly[slotOf(series, midnight, passed)] ?? 0),
    0,
  );
  const past = pastDaysOf(series, account, hours);
  if (past.length < minDays) return null;
  const usual = median(past);
  return { account, today, usual, mood: moodOf(today, usual) };
}

/** An account whose usual day is not known yet, and the comparable days it has so far. */
export interface Learning {
  readonly account: AccountSeries;
  readonly days: number;
}

/** How far each account is from having a usual day, the nearest first. */
export function learningOf(series: Series): Learning[] {
  return series.accounts
    .filter(isLive)
    .map((account) => {
      const read = readHours(series, account);
      // Before today's first reading, a past day counts when it knows every hour so far.
      const past = pastDaysOf(series, account, read.length > 0 ? read : hoursSoFar(series));
      return { account, days: Math.min(minDays, past.length) };
    })
    .toSorted((a, b) => b.days - a.days);
}

export interface Today {
  /** Accounts that stand out first, furthest from usual; then the rest, busiest first. */
  readonly uses: readonly DayUse[];
  readonly busier: number;
  readonly quieter: number;
  readonly weekend: boolean;
}

const gapOf = (use: DayUse): number => Math.abs(use.today - use.usual);

function byInterest(a: DayUse, b: DayUse): number {
  const odd = Number(b.mood !== "usual") - Number(a.mood !== "usual");
  if (odd !== 0) return odd;
  return a.mood === "usual" ? b.today - a.today : gapOf(b) - gapOf(a);
}

export function todayOf(series: Series): Today {
  const uses = series.accounts
    .map((account) => dayUseOf(series, account))
    .filter((use): use is DayUse => use !== null)
    .toSorted(byInterest);
  return {
    uses,
    busier: uses.filter((use) => use.mood === "busier").length,
    quieter: uses.filter((use) => use.mood === "quieter").length,
    weekend: isWeekend(series.now),
  };
}

/** The Dashboard section's answer, for its selector card. */
export function todayHeadline({ uses, busier, quieter }: Today): string {
  if (uses.length === 0) return "Not enough history yet";
  if (busier === 0 && quieter === 0) return "Today is as usual";
  if (busier > 0 && quieter > 0) return `${busier} busier, ${quieter} quieter than usual`;
  return `${plural(busier + quieter, "account")} ${busier > 0 ? "busier" : "quieter"} than usual`;
}
