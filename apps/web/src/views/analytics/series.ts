import { providerName } from "@headroom/view-model/labels";

import type { AccountStory, Analytics, Reading } from "@headroom/view-model/analytics";

import { hour } from "./format.ts";

/**
 * Hour-by-hour series for the Analytics cards, derived from the stored history in view-model analytics.
 *
 * Units: a slot is one hour. `hourly` holds percentage points of that account's own limit; values from different
 * accounts are never added. Combined measures count accounts instead. An unknown hour is null, never zero.
 */

/** The hours of the last 30 days, the current one last. */
export const slotCount = 30 * 24;

/** One window of an account's main limit, as it filled hour by hour. */
interface Curve {
  readonly key: string;
  readonly start: number;
  /** The reset, or when a reset credit ended the window early. */
  readonly end: number;
  readonly peak: number;
  /** When it reached 100 %, if it did. */
  readonly hitAt: number | null;
  /** When the lock ended: the reset, or the early reset. Null when it never reached 100 %. */
  readonly lockEnd: number | null;
  readonly early: boolean;
  /** The window still running; its `end` is the coming reset. */
  readonly current: boolean;
  readonly readings: readonly Reading[];
}

export interface AccountSeries {
  readonly id: string;
  readonly story: AccountStory;
  /** Unique on the page: "Claude Max", "Claude Pro (side project)", "Cursor (personal 2)". */
  readonly label: string;
  /** Oldest first, the current window last. Covers the whole fetched range, up to 90 days. */
  readonly curves: readonly Curve[];
  /** Percentage points of this account's limit used in each slot; null when no reading covers it. */
  readonly hourly: readonly (number | null)[];
  readonly locked: readonly boolean[];
  /** Points an hour that would use the limit exactly by its reset. */
  readonly evenHour: number;
}

/** A time a main limit reached 100 %, and when it opened again. */
interface Runout {
  readonly accountId: string;
  readonly at: number;
  readonly until: number;
}

export interface Series {
  /** Start of slot 0, on the hour. */
  readonly from: number;
  readonly now: number;
  readonly accounts: readonly AccountSeries[];
  /** Accounts active in each slot. A count, never a sum of percentages. */
  readonly active: readonly number[];
  /** Accounts locked at their main limit in each slot. */
  readonly locked: readonly number[];
  /** Run-outs inside the 30 days, oldest first. */
  readonly runouts: readonly Runout[];
  /** For each hour of the week (Monday 00:00 is 0), whether the owner usually works then. */
  readonly working: readonly boolean[];
  /** False when there is too little data for a pattern; `working` then holds the default 08:00-20:00 on weekdays. */
  readonly hasPattern: boolean;
}

const minPatternDays = 14;

/** Start of the local hour holding `at`; moves the grid in half-hour and 45-minute zones. */
function localHour(at: number): number {
  const shift = -new Date(at).getTimezoneOffset() * 60_000;
  return Math.floor((at + shift) / hour) * hour - shift;
}

/** The documented default when no pattern shows: weekdays 08:00 to 20:00. */
const defaultWorking: readonly boolean[] = Array.from({ length: 168 }, (_, index) => {
  const weekday = Math.floor(index / 24) < 5;
  const clock = index % 24;
  return weekday && clock >= 8 && clock < 20;
});

/** Monday 00:00 is 0, Sunday 23:00 is 167, in local time. */
export function hourOfWeek(at: number): number {
  const date = new Date(at);
  return ((date.getDay() + 6) % 7) * 24 + date.getHours();
}

/** An account is active in a slot when it used at least an even hour's share: as fast as the limit renews. */
function isActive(account: AccountSeries, slot: number): boolean {
  const value = account.hourly[slot];
  return value !== null && value !== undefined && value >= account.evenHour;
}

/** Used percent of the main limit at an instant, from the window that holds it. Null when unknown. */
export function usedAt(account: AccountSeries, at: number): number | null {
  const curve = account.curves.find((entry) => at >= entry.start && at < entry.end);
  if (curve === undefined) return null;
  let last: number | null = null;
  for (const reading of curve.readings) {
    if (reading.at > at) break;
    last = reading.used;
  }
  return last;
}

// A plan that already names its product stands alone: "SuperGrok", "Google AI Pro".
function baseLabel(story: AccountStory): string {
  if (story.plan === null) return story.providerName;
  const standalone = story.plan.includes(story.providerName) || story.plan.split(" ").length >= 3;
  return standalone ? story.plan : `${story.providerName} ${story.plan}`;
}

const countOf = (list: readonly string[], value: string): number =>
  list.filter((entry) => entry === value).length;

/** Page-unique labels: the plan when it tells accounts apart, then the account name, then a number. */
function labelsOf(stories: readonly AccountStory[]): Map<string, string> {
  const base = baseLabel;
  const count = countOf;
  const plain = stories.map(base);
  const named = stories.map((story, index) => {
    const label = plain[index] ?? base(story);
    return count(plain, label) > 1 ? `${label} (${story.name.toLowerCase()})` : label;
  });
  const labels = new Map<string, string>();
  stories.forEach((story, index) => {
    const label = named[index] ?? base(story);
    const before = named.slice(0, index).filter((entry) => entry === label).length;
    labels.set(story.id, before === 0 ? label : label.replace(/\)$/, ` ${before + 1})`));
  });
  return labels;
}

function curvesOf(story: AccountStory, now: number): Curve[] {
  const limit = story.primary;
  const closed: Curve[] = [...limit.past, ...limit.fragments]
    .toSorted((a, b) => a.start - b.start)
    .map((window) => ({
      key: window.key,
      start: window.start,
      end: window.end,
      peak: window.peak,
      hitAt: window.limitHitAt,
      lockEnd: window.limitHitAt === null ? null : window.end,
      early: window.ended === "reset_early",
      current: false,
      readings: window.curve,
    }));
  // A lock still in progress runs from the hour the limit reached 100 % to now; it is not an ended window.
  const hitAt = limit.readings.find((reading) => (reading.used ?? 0) >= 100)?.at ?? null;
  const locked = limit.used >= 100;
  const current: Curve = {
    key: `${limit.key}:current`,
    start: limit.start,
    end: limit.end,
    peak: limit.used,
    hitAt: locked ? (hitAt ?? Math.min(now, limit.end)) : null,
    lockEnd: locked ? Math.min(now, limit.end) : null,
    early: false,
    current: true,
    readings: limit.readings,
  };
  return [...closed, current];
}

/**
 * Spread each rise between two readings over the slots it covers. A gap between readings stays unknown.
 *
 * A stored reading is the highest of its hour, stamped with the hour's start, so it holds at the end of that hour:
 * the rise from the 09:00 reading to the 10:00 one happened after 10:00.
 */
function hourlyOf(curves: readonly Curve[], from: number, now: number): (number | null)[] {
  const values = Array.from({ length: slotCount }, () => 0);
  const seen = Array.from({ length: slotCount }, () => false);
  for (const curve of curves) {
    const stop = Math.min(now, curve.end);
    const readings = curve.readings.map(({ at, used }) => ({
      at: Math.min(at + hour, stop),
      used,
    }));
    for (let index = 1; index < readings.length; index += 1) {
      const a = readings[index - 1];
      const b = readings[index];
      if (a === undefined || b === undefined || b.at <= a.at) continue;
      if (a.used === null || b.used === null) continue;
      const rise = Math.max(0, b.used - a.used);
      for (let at = a.at; at < b.at;) {
        const slot = Math.floor((at - from) / hour);
        const next = Math.min(b.at, from + (slot + 1) * hour);
        if (slot >= 0 && slot < slotCount) {
          values[slot] = (values[slot] ?? 0) + (rise * (next - at)) / (b.at - a.at);
          seen[slot] = true;
        }
        at = next;
      }
    }
  }
  return values.map((value, slot) => (seen[slot] === true ? value : null));
}

function lockedOf(curves: readonly Curve[], from: number): boolean[] {
  const locked = Array.from({ length: slotCount }, () => false);
  for (const curve of curves) {
    if (curve.hitAt === null || curve.lockEnd === null) continue;
    const first = Math.max(0, Math.floor((curve.hitAt - from) / hour));
    const last = Math.min(slotCount, Math.ceil((curve.lockEnd - from) / hour));
    for (let slot = first; slot < last; slot += 1) locked[slot] = true;
  }
  return locked;
}

/** Accounts active and locked in each slot, and the run-outs inside the 30 days, for a set of accounts. */
function totalsOf(
  accounts: readonly AccountSeries[],
  from: number,
  now: number,
): Pick<Series, "active" | "locked" | "runouts"> {
  const active = Array.from(
    { length: slotCount },
    (_, slot) => accounts.filter((account) => isActive(account, slot)).length,
  );
  const locked = Array.from(
    { length: slotCount },
    (_, slot) => accounts.filter((account) => account.locked[slot] === true).length,
  );
  const runouts = accounts
    .flatMap((account) =>
      account.curves
        .filter((curve) => curve.hitAt !== null && curve.hitAt >= from && curve.hitAt <= now)
        .map((curve) => ({
          accountId: account.id,
          at: curve.hitAt ?? curve.end,
          until: curve.lockEnd ?? curve.end,
        })),
    )
    .toSorted((a, b) => a.at - b.at);
  return { active, locked, runouts };
}

/** Build the hourly series for the last 30 days from the Analytics model. */
export function buildSeries(analytics: Analytics, now: number): Series {
  const from = localHour(now) - (slotCount - 1) * hour;
  const labels = labelsOf(analytics.accounts);
  const accounts: AccountSeries[] = analytics.accounts.map((story) => {
    const curves = curvesOf(story, now);
    const length = story.primary.end - story.primary.start;
    return {
      id: story.id,
      story,
      label: labels.get(story.id) ?? providerName(story.provider),
      curves,
      hourly: hourlyOf(curves, from, now),
      locked: lockedOf(curves, from),
      evenHour: 100 / Math.max(1, length / hour),
    };
  });
  const { active, locked, runouts } = totalsOf(accounts, from, now);

  // Usual working hours: an hour of the week is working when, in at least half of the weeks that have data
  // for it, about a third of the accounts were active. Slots with no data for any account do not count.
  const observed = Array.from({ length: 168 }, () => 0);
  const busy = Array.from({ length: 168 }, () => 0);
  const threshold = Math.max(1, Math.round(accounts.length * 0.35));
  let observedSlots = 0;
  for (let slot = 0; slot < slotCount; slot += 1) {
    if (!accounts.some((account) => (account.hourly[slot] ?? null) !== null)) continue;
    observedSlots += 1;
    const index = hourOfWeek(from + slot * hour);
    observed[index] = (observed[index] ?? 0) + 1;
    if ((active[slot] ?? 0) >= threshold) busy[index] = (busy[index] ?? 0) + 1;
  }
  const usual = observed.map((seen, index) => seen > 0 && (busy[index] ?? 0) / seen >= 0.5);
  // Under two weeks of data, or with no qualifying hour, there is no pattern to trust.
  const hasPattern = observedSlots >= minPatternDays * 24 && usual.some(Boolean);
  const working = hasPattern ? usual : defaultWorking;

  return { from, now, accounts, active, locked, runouts, working, hasPattern };
}

/**
 * The series for one account, or every account when `id` is null or names no account in it. The counts and
 * run-outs cover that account alone; the usual working hours stay the owner's, found from every account.
 */
export function narrowSeries(series: Series, id: string | null): Series {
  if (id === null || !series.accounts.some((account) => account.id === id)) return series;
  const accounts = series.accounts.filter((account) => account.id === id);
  return { ...series, accounts, ...totalsOf(accounts, series.from, series.now) };
}
