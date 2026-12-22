import { hour, midnightOf } from "./format.ts";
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
const minDays = 4;
/** A gap under this many points of the limit never stands out, however large the ratio. */
const minGap = 3;
const busierRatio = 1.5;
const quieterRatio = 0.5;

const isWeekend = (at: number): boolean => [0, 6].includes(new Date(at).getDay());

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const high = sorted[mid] ?? 0;
  return sorted.length % 2 === 1 ? high : ((sorted[mid - 1] ?? 0) + high) / 2;
}

/**
 * Points used in the `span` after a day's midnight. Null when an hour is unknown or the account sat locked: neither
 * says how much the owner would have used.
 */
function usedAfter(
  series: Series,
  account: AccountSeries,
  midnight: number,
  span: number,
): number | null {
  let total = 0;
  for (let passed = 0; passed < span; passed += hour) {
    const slot = Math.floor((midnight + passed - series.from) / hour);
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

/** One account's day against its usual one; null when today has no reading or too few past days compare. */
function dayUseOf(series: Series, account: AccountSeries): DayUse | null {
  if (account.story.inactive || account.story.stale) return null;
  const midnight = midnightOf(series.now);
  const span = series.now - midnight;
  const hours = account.hourly.slice(Math.max(0, Math.floor((midnight - series.from) / hour)));
  const known = hours.filter((value) => value !== null);
  if (known.length === 0) return null;
  const today = known.reduce((sum, value) => sum + value, 0);
  const past: number[] = [];
  for (let back = 1; midnightOf(series.now, -back) >= series.from; back += 1) {
    const start = midnightOf(series.now, -back);
    if (isWeekend(start) !== isWeekend(midnight)) continue;
    const used = usedAfter(series, account, start, span);
    if (used !== null) past.push(used);
  }
  if (past.length < minDays) return null;
  const usual = median(past);
  return { account, today, usual, mood: moodOf(today, usual) };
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
  const count = busier + quieter;
  return `${count} ${count === 1 ? "account" : "accounts"} ${busier > 0 ? "busier" : "quieter"} than usual`;
}
