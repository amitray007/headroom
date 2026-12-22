import { MIN_WINDOWS } from "@headroom/view-model/analytics";

import { hour } from "./format.ts";
import { hourOfWeek, usedAt, type AccountSeries, type Series } from "./series.ts";

/** A change to a plan worth making. */
export interface PlanChange {
  readonly kind: "move" | "upgrade" | "downsize" | "cancel";
  readonly account: AccountSeries;
  readonly title: string;
  readonly caption: string;
  /** Working hours in the last 30 days the account sat locked; 0 for a plan that is too big. */
  readonly blocked: number;
  /** US dollars a month left unused; null when the price is unknown or the change is about lost hours. */
  readonly saves: number | null;
}

export interface PlanChanges {
  readonly changes: readonly PlanChange[];
  /** Plans to keep as they are. */
  readonly keep: number;
  /** Plans with too few finished windows to judge. */
  readonly thin: number;
}

const minBlockedHours = 8;
/** Another account takes work only if it stayed under this while the first was locked... */
const roomMax = 80;
/** ...and its average peak is under this. */
const roomAverage = 70;
const downsizeAverage = 45;
/** Dollars a month under which a smaller plan is not worth the switch. */
const downsizePrice = 50;
const cancelAverage = 25;
/** A plan whose busiest window came this close to the limit is never called too big. */
const downsizePeak = 90;

/** Hours an account sat locked while the owner usually works. */
function lockedWorkSlots(series: Series, account: AccountSeries): number[] {
  return account.locked.flatMap((locked, slot) =>
    locked && series.working[hourOfWeek(series.from + slot * hour)] === true ? [slot] : [],
  );
}

/** The highest reading of `account` in the given hours; null when none covers them. */
function peakDuring(
  series: Series,
  account: AccountSeries,
  slots: readonly number[],
): number | null {
  const values = slots
    .map((slot) => usedAt(account, series.from + slot * hour))
    .filter((value) => value !== null);
  return values.length === 0 ? null : Math.max(...values);
}

/** Another account of the same provider that had room while `account` was locked, emptiest first. */
function accountWithRoom(
  series: Series,
  account: AccountSeries,
  slots: readonly number[],
): AccountSeries | null {
  const room = series.accounts
    .filter(
      (other) =>
        other !== account &&
        !other.story.inactive &&
        other.story.provider === account.story.provider &&
        (other.story.primary.averagePeak ?? 100) < roomAverage,
    )
    .flatMap((other) => {
      const peak = peakDuring(series, other, slots);
      return peak === null || peak >= roomMax ? [] : [{ other, peak }];
    })
    .toSorted((a, b) => a.peak - b.peak)[0];
  return room?.other ?? null;
}

const isWork = (account: AccountSeries): boolean =>
  account.story.name === "Team" || account.story.name === "Work";

function unblock(
  series: Series,
  account: AccountSeries,
  slots: readonly number[],
): PlanChange & { readonly target: AccountSeries | null } {
  const target = accountWithRoom(series, account, slots);
  const shared = { account, blocked: slots.length, saves: null, target };
  if (target === null)
    return {
      ...shared,
      kind: "upgrade",
      title: `Upgrade ${account.label}`,
      caption: "While you work, last 30 days",
    };
  return {
    ...shared,
    kind: "move",
    title: `Move work from ${account.label} to ${target.label}`,
    caption:
      isWork(account) || isWork(target)
        ? "Check that this work may run there"
        : "While you work, last 30 days",
  };
}

function shrink(account: AccountSeries, average: number): PlanChange | null {
  const { primary, monthlyCost } = account.story;
  const highest = Math.max(primary.used, ...primary.past.map((window) => window.peak));
  const cancel = average < cancelAverage;
  // A free or included plan costs nothing to keep.
  const worthIt = monthlyCost === null ? cancel : monthlyCost >= (cancel ? 1 : downsizePrice);
  if (average >= downsizeAverage || highest >= downsizePeak || !worthIt) return null;
  return {
    kind: cancel ? "cancel" : "downsize",
    account,
    title: `${cancel ? "Downsize or cancel" : "Downsize"} ${account.label}`,
    caption: `Highest ${Math.round(highest)}% of the limit`,
    blocked: 0,
    saves: monthlyCost === null ? null : (monthlyCost * (100 - average)) / 100,
  };
}

/** Blocked hours first, then money. The two units are never combined. */
function byImpact(a: PlanChange, b: PlanChange): number {
  return b.blocked - a.blocked || (b.saves ?? -1) - (a.saves ?? -1);
}

/**
 * The plan changes worth making for `subjects`: work an account blocked, or a plan far bigger than its use. Every
 * account in `series` can still take a subject's work.
 */
export function planChangesOf(
  series: Series,
  subjects: readonly AccountSeries[] = series.accounts,
): PlanChanges {
  const accounts = subjects.filter((account) => !account.story.inactive);
  const judged = accounts.filter(
    ({ story }) => story.primary.averagePeak !== null && story.primary.past.length >= MIN_WINDOWS,
  );
  const blocked = judged
    .map((account) => ({ account, slots: lockedWorkSlots(series, account) }))
    .filter(({ slots }) => slots.length >= minBlockedHours)
    .map(({ account, slots }) => unblock(series, account, slots));
  // An account that should take another's work keeps its room: never also suggest shrinking it.
  const busy = new Set(blocked.flatMap(({ account, target }) => [account, target]));
  const tooBig = judged
    .filter((account) => !busy.has(account))
    .map((account) => shrink(account, account.story.primary.averagePeak ?? 100))
    .filter((change) => change !== null);
  const changes = [...blocked, ...tooBig].toSorted(byImpact);
  return {
    changes,
    keep: judged.length - changes.length,
    thin: accounts.length - judged.length,
  };
}
