import { isReadable } from "./forecast.ts";
import { hour, midnightOf } from "./format.ts";
import { nextDays } from "./sections.ts";
import { usedAt, type AccountSeries, type Series } from "./series.ts";

/**
 * Room left per provider for the Forecast charts: the last days as read, then the coming days if the pace holds,
 * refilled at each reset. Accounts of one provider share a line only when their plan sizes are known, each weighted
 * by its size; a percentage of a small plan and of a large one are never treated as equal.
 */

type Provider = AccountSeries["story"]["provider"];

/**
 * Weekly allowance of each plan against the provider's smallest paid one, by the plan name the provider reports.
 * Claude: support.claude.com articles 11049741 (Max, 5 times Pro every week) and 17728952 (Ultra, 10 times).
 * Codex: "prolite", "pro" and "promax" are Pro 100, 200 and 500 in the official CLI; 10, 20 and 50 times Plus
 * follow from the 5x and 20x tiers and the October 28, 2026 doubling in OpenAI's release notes. Checked 2026-12-22.
 */
const planSizes: Partial<Record<Provider, Readonly<Record<string, number>>>> = {
  claude: { pro: 1, max: 5, ultra: 10 },
  codex: { plus: 1, prolite: 10, pro: 20, promax: 50 },
};

const pastDays = 4;

export interface Point {
  readonly at: number;
  /** Percent of the line's room left; null when a reading is missing. */
  readonly left: number | null;
}

interface Member {
  readonly account: AccountSeries;
  readonly size: number;
}

/** One line of a chart: one account, or several weighted by plan size. */
export interface RoomLine {
  readonly key: string;
  readonly label: string;
  readonly members: readonly Member[];
  /** Percent left now. */
  readonly left: number;
  /** Percent of the line used per day; null when it is too early to forecast. */
  readonly perDay: number | null;
  readonly past: readonly Point[];
  /** Empty when it is too early to forecast. */
  readonly next: readonly Point[];
  /** When nothing is left, if that comes before the chart ends. */
  readonly runsOut: number | null;
}

export interface ProviderRoom {
  readonly provider: Provider;
  readonly name: string;
  readonly accounts: readonly AccountSeries[];
  readonly lines: readonly RoomLine[];
}

const planOf = (account: AccountSeries): string | null => account.story.plan?.toLowerCase() ?? null;

function sizeOf(account: AccountSeries): number | null {
  const plan = planOf(account);
  return plan === null ? null : (planSizes[account.story.provider]?.[plan] ?? null);
}

/** The accounts as one weighted line, or null when their sizes or reset cycles cannot be compared. */
function poolOf(accounts: readonly AccountSeries[]): Member[] | null {
  if (accounts.length === 1) return accounts.map((account) => ({ account, size: 1 }));
  if (new Set(accounts.map((account) => account.story.primary.kind)).size > 1) return null;
  const plans = new Set(accounts.map(planOf));
  if (plans.size === 1 && !plans.has(null))
    return accounts.map((account) => ({ account, size: 1 }));
  const sized = accounts.flatMap((account) => {
    const size = sizeOf(account);
    return size === null ? [] : [{ account, size }];
  });
  if (sized.length < accounts.length) return null;
  const smallest = Math.min(...sized.map((member) => member.size));
  return sized.map(({ account, size }) => ({ account, size: size / smallest }));
}

const totalSize = (members: readonly Member[]): number =>
  members.reduce((sum, member) => sum + member.size, 0);

const usedNow = (account: AccountSeries): number => Math.min(100, account.story.primary.used);

/** Weighted percent left at a past instant; null when one of the accounts has no reading then. */
function leftAt(members: readonly Member[], at: number): number | null {
  let left = 0;
  for (const { account, size } of members) {
    const used = usedAt(account, at);
    if (used === null) return null;
    left += size * (100 - Math.min(100, used));
  }
  return left / totalSize(members);
}

function pastOf(members: readonly Member[], now: number, left: number): Point[] {
  const points: Point[] = [];
  for (let at = midnightOf(now, -pastDays); at < now; at += hour)
    points.push({ at, left: leftAt(members, at) });
  return [...points, { at: now, left }];
}

/**
 * Percent of its own limit an account uses in an hour: its window's pace, the rule its forecast uses, so a line and
 * its accounts agree. A window too young for a pace takes the last seven days instead; null when those are unknown.
 */
function hourlyUse(series: Series, account: AccountSeries): number | null {
  const { projectedAtReset, start } = account.story.primary;
  if (projectedAtReset !== null)
    return (usedNow(account) * hour) / Math.max(hour, series.now - start);
  const last = Math.floor((series.now - series.from) / hour);
  const known = account.hourly
    .slice(Math.max(0, last - 7 * 24), last)
    .filter((value) => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0) / known.length;
}

/** Points of the line used per hour; null when it is too early to forecast. */
function burnOf(series: Series, members: readonly Member[]): number | null {
  // Alone, an account shows only its own forecast. Among others, its last week stands in.
  if (members.length === 1 && members[0]?.account.story.primary.projectedAtReset === null)
    return null;
  let burn = 0;
  for (const { account, size } of members) {
    const use = hourlyUse(series, account);
    if (use === null) return null;
    burn += size * use;
  }
  return burn;
}

interface Tank {
  readonly full: number;
  readonly length: number;
  left: number;
  reset: number;
}

const empty = 0.01;

/**
 * The coming days at a steady `burn`. Work goes to the account that resets soonest while it has room, and a reset
 * refills its account.
 */
function nextOf(members: readonly Member[], now: number, until: number, burn: number): Point[] {
  const total = totalSize(members);
  const tanks = members.map(({ account, size }): Tank => {
    const { start, end } = account.story.primary;
    return {
      full: size * 100,
      left: size * (100 - usedNow(account)),
      reset: end,
      length: Math.max(hour, end - start),
    };
  });
  const left = (): number => tanks.reduce((sum, tank) => sum + tank.left, 0);
  const points: Point[] = [{ at: now, left: left() / total }];
  for (let at = now; at < until;) {
    // Stop at the moment the line empties, so it names the same time as the account's own forecast.
    const runsDry = burn > 0 && left() > empty ? at + (left() / burn) * hour : until;
    const next = Math.min(
      until,
      at + hour,
      Math.max(at + 1, runsDry),
      ...tanks.map((tank) => tank.reset),
    );
    let need = (burn * (next - at)) / hour;
    for (const tank of tanks.toSorted((a, b) => a.reset - b.reset)) {
      const taken = Math.min(tank.left, need);
      tank.left -= taken;
      need -= taken;
    }
    points.push({ at: next, left: left() / total });
    const resetting = tanks.filter((tank) => tank.reset <= next);
    for (const tank of resetting) {
      tank.left = tank.full;
      tank.reset += tank.length;
    }
    if (resetting.length > 0) points.push({ at: next, left: left() / total });
    at = next;
  }
  return points;
}

/** The end of the charts: midnight after the last day ahead. */
export const horizonOf = (now: number): number => midnightOf(now, nextDays + 1);

const isEmpty = (point: Point): boolean => point.left !== null && point.left <= empty;

function lineOf(series: Series, members: readonly Member[], key: string, label: string): RoomLine {
  const { now } = series;
  const size = totalSize(members);
  const left =
    members.reduce((sum, member) => sum + member.size * (100 - usedNow(member.account)), 0) / size;
  const burn = burnOf(series, members);
  const next = burn === null ? [] : nextOf(members, now, horizonOf(now), burn);
  return {
    key,
    label,
    members,
    left,
    perDay: burn === null ? null : (burn * 24) / size,
    past: pastOf(members, now, left),
    next,
    runsOut: left <= empty ? now : (next.find(isEmpty)?.at ?? null),
  };
}

function linesOf(
  series: Series,
  provider: Provider,
  name: string,
  accounts: readonly AccountSeries[],
) {
  if (accounts.length === 0) return [];
  const pool = poolOf(accounts);
  if (pool !== null) return [lineOf(series, pool, provider, name)];
  return accounts.map((account) =>
    lineOf(series, [{ account, size: 1 }], account.id, account.label),
  );
}

/** Every provider with a limit, in the page's account order. */
export function roomOf(series: Series): ProviderRoom[] {
  const providers = [...new Set(series.accounts.map((account) => account.story.provider))];
  return providers.map((provider) => {
    const accounts = series.accounts.filter((account) => account.story.provider === provider);
    const name = accounts[0]?.story.providerName ?? provider;
    const readable = accounts.filter((account) => isReadable(account, series.now));
    return { provider, name, accounts, lines: linesOf(series, provider, name, readable) };
  });
}

/** How the plans of a weighted line compare: "Max = 5x". Null when every account counts the same. */
export function sizeNote(room: ProviderRoom): string | null {
  const notes = room.lines
    .flatMap((line) => line.members)
    .filter((member) => member.size !== 1)
    .map(
      ({ account, size }) => `${account.story.plan ?? account.label} = ${Number(size.toFixed(1))}x`,
    );
  return notes.length === 0 ? null : [...new Set(notes)].join(", ");
}

export interface Span {
  readonly from: number;
  readonly to: number;
}

/** The stretches of a forecast with nothing left. */
export function drySpans(points: readonly Point[]): Span[] {
  const spans: { from: number; to: number }[] = [];
  points.forEach((point, index) => {
    const before = points[index - 1];
    if (before === undefined || !isEmpty(before) || !isEmpty(point)) return;
    const open = spans.at(-1);
    if (open?.to === before.at) open.to = point.at;
    else spans.push({ from: before.at, to: point.at });
  });
  return spans;
}
