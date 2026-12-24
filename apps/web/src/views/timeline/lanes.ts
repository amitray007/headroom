import type { Provider } from "@headroom/core/contracts";

import type { OverviewConnection } from "../../api.ts";
import {
  isInactive,
  meterWindows,
  monthAfter,
  monthBefore,
  type MeterWindow,
  type WindowKind,
} from "@headroom/view-model/accounts";
import { earlyResetsOf, type EarlyReset } from "@headroom/view-model/early-resets";
import { accountName, groupByProvider } from "@headroom/view-model/labels";
import { presentPanel } from "@headroom/view-model/present";
import { captionOf, toneOf, type Caption, type Tone } from "@headroom/view-model/tone";

/**
 * The accounts as lanes of the Timeline: for one window kind, each account that has such a window gets its
 * current window as a span from when it opened to when it resets, plus its banked reset expiries. Also the
 * Up Next and Watch List builders. Pure; an unknown value stays null.
 */

export type TimelineKind = Exclude<WindowKind, "other">;

export const timelineKinds: readonly { readonly value: TimelineKind; readonly label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "session", label: "5-Hour" },
  { value: "cycle", label: "Cycle" },
];

const day = 86_400_000;
/** Banked resets that expire within this long are flagged "Expires Soon". */
export const expiresSoonMs = 3 * day;

export interface Bank {
  readonly at: number;
  /** Position among the account's banked resets, soonest first, from 0. */
  readonly index: number;
  readonly count: number;
  /** Singular noun, such as "Reset Credit". */
  readonly label: string;
}

/** A limit of the lane that reset before its scheduled time. */
export interface EarlyMark {
  readonly index: number;
  readonly reset: EarlyReset;
  /** The limit's name for sentences, such as "Weekly Sonnet". */
  readonly short: string;
}

type Spanned = MeterWindow & { start: number; end: number; seconds: number };

export interface Lane {
  readonly id: string;
  readonly connection: OverviewConnection;
  readonly kind: TimelineKind;
  /** Every meter of this kind, for the popover. */
  readonly meters: readonly MeterWindow[];
  /** The window the bar stands for: the one with the most used. */
  readonly drawn: MeterWindow;
  /** current: open now. idle: a session that has not started. ended: the last reading is of a window that closed. */
  readonly phase: "current" | "idle" | "ended";
  readonly used: number | null;
  readonly start: number;
  readonly end: number;
  readonly lengthMs: number;
  /** When the window before this one opened, and when the one after it resets. */
  readonly prevStart: number;
  readonly nextEnd: number;
  readonly banks: readonly Bank[];
  /** Early resets of this lane's limits, newest first. */
  readonly early: readonly EarlyMark[];
  readonly inactive: boolean;
}

function hasSpan(window: MeterWindow): window is Spanned {
  return window.start !== null && window.end !== null && window.seconds !== null;
}

interface Banked {
  /** Null when the provider did not report how many. */
  readonly count: number | null;
  /** Singular noun: "Reset Grant" for Claude, "Reset Credit" for Codex. */
  readonly label: string;
  readonly expiries: readonly number[];
}

/** The banked resets of an account: Claude shows them as a summary, Codex as a cell. Null when it has none to report. */
function bankedOf(connection: OverviewConnection, now: number): Banked | null {
  const panel = presentPanel(connection, now);
  if (panel.banked !== null) return panel.banked;
  for (const cell of panel.cells) {
    if (cell.kind === "resets") {
      return { count: cell.count, label: "Reset Credit", expiries: cell.expiries };
    }
  }
  return null;
}

/** Banked reset expiries still ahead of `now`, soonest first. */
function banksOf(connection: OverviewConnection, now: number): Bank[] {
  const banked = bankedOf(connection, now);
  if (banked === null) return [];
  const ahead = banked.expiries.filter((at) => at > now);
  return ahead.map((at, index) => ({ at, index, count: ahead.length, label: banked.label }));
}

/** Early resets of these meters that have happened by `now`, newest first. */
function earlyOf(
  connection: OverviewConnection,
  meters: readonly MeterWindow[],
  now: number,
): EarlyMark[] {
  const marks: EarlyMark[] = [];
  for (const reset of earlyResetsOf(connection)) {
    const meter = meters.find((item) => item.key === reset.metricKey);
    if (meter !== undefined && reset.at <= now) {
      marks.push({ index: marks.length, reset, short: meter.short });
    }
  }
  return marks;
}

/** A cycle of 28 to 31 days, give or take a clock change, runs by the calendar month. */
function isMonthly(kind: TimelineKind, lengthMs: number): boolean {
  return kind === "cycle" && lengthMs >= 27.5 * day && lengthMs <= 31.5 * day;
}

function neighboursOf(
  kind: TimelineKind,
  start: number,
  end: number,
  lengthMs: number,
): Pick<Lane, "prevStart" | "nextEnd"> {
  return isMonthly(kind, lengthMs)
    ? { prevStart: monthBefore(start), nextEnd: monthAfter(end) }
    : { prevStart: start - lengthMs, nextEnd: end + lengthMs };
}

/** The lane an account draws for a window kind, or null when it has no window of that kind to draw. */
export function laneOf(
  connection: OverviewConnection,
  kind: TimelineKind,
  now: number,
): Lane | null {
  const meters = meterWindows(connection, now).filter(
    (window) => window.kind === kind && !window.unlimited,
  );
  const base = {
    id: `${connection.id}:${kind}`,
    connection,
    kind,
    meters,
    banks: banksOf(connection, now),
    early: earlyOf(connection, meters, now),
    inactive: isInactive(connection),
  };
  const drawn = meters
    .filter((window) => !window.notStarted)
    .filter(hasSpan)
    .toSorted((a, b) => (b.used ?? -1) - (a.used ?? -1) || a.end - b.end)[0];
  if (drawn !== undefined) {
    const lengthMs = drawn.seconds * 1000;
    return {
      ...base,
      drawn,
      phase: drawn.end <= now ? "ended" : "current",
      used: drawn.used,
      start: drawn.start,
      end: drawn.end,
      lengthMs,
      ...neighboursOf(kind, drawn.start, drawn.end, lengthMs),
    };
  }
  const idle = meters.find((window) => window.notStarted && window.seconds !== null);
  if (idle === undefined || idle.seconds === null) return null;
  const lengthMs = idle.seconds * 1000;
  return {
    ...base,
    drawn: idle,
    phase: "idle",
    used: null,
    start: now,
    end: now + lengthMs,
    lengthMs,
    ...neighboursOf(kind, now, now + lengthMs, lengthMs),
  };
}

export interface LaneGroup {
  readonly provider: Provider;
  readonly lanes: readonly Lane[];
}

/** Lanes grouped by provider in the owner's order; providers and accounts with nothing to draw are left out. */
export function laneGroups(
  connections: readonly OverviewConnection[],
  providerOrder: readonly Provider[],
  kind: TimelineKind,
  now: number,
): LaneGroup[] {
  return groupByProvider(connections, providerOrder)
    .map(({ provider, connections: members }) => ({
      provider,
      lanes: members.flatMap((connection) => laneOf(connection, kind, now) ?? []),
    }))
    .filter((group) => group.lanes.length > 0);
}

/** A short name for a limit, for the chips: "Session", "Weekly", "Fable", "Included". */
export function limitName(meter: Pick<MeterWindow, "label" | "window">): string {
  const { label, window } = meter;
  if (label !== "Weekly" || window === null) return label;
  return /^(all models|7 days|weekly)$/i.test(window) ? label : window;
}

export interface UpNextItem {
  readonly id: string;
  readonly connection: OverviewConnection;
  readonly kind: TimelineKind;
  /** The limit's name, when the account has more than one reset of this kind; null otherwise. */
  readonly name: string | null;
  readonly end: number;
  /** The most used of the limits that reset then. */
  readonly used: number | null;
  readonly inactive: boolean;
}

const kindOrder: readonly TimelineKind[] = ["session", "weekly", "cycle"];

const minute = 60_000;

/** The lane's limits that will reset, one list for each reset time. Shares have no reset of their own. */
function openResets(lane: Lane, now: number): Spanned[][] {
  const byMinute = new Map<number, Spanned[]>();
  for (const meter of lane.meters.filter(hasSpan)) {
    if (meter.notStarted || meter.share || meter.end <= now) continue;
    const at = Math.round(meter.end / minute);
    byMinute.set(at, [...(byMinute.get(at) ?? []), meter]);
  }
  return [...byMinute.values()];
}

function upNextItem(lane: Lane, meters: readonly Spanned[], named: boolean): UpNextItem[] {
  const [top] = meters.toSorted((a, b) => (b.used ?? -1) - (a.used ?? -1));
  if (top === undefined) return [];
  return [
    {
      id: `${lane.id}:${top.key}`,
      connection: lane.connection,
      kind: lane.kind,
      name: named ? meters.map((meter) => meter.short).join(", ") : null,
      end: top.end,
      used: top.used,
      inactive: lane.inactive,
    },
  ];
}

/** Every reset ahead, soonest first. Sessions that have not started do not reset. */
export function upNextItems(connections: readonly OverviewConnection[], now: number): UpNextItem[] {
  const items = connections.flatMap((connection) =>
    kindOrder.flatMap((kind) => {
      const lane = laneOf(connection, kind, now);
      if (lane === null) return [];
      const resets = openResets(lane, now);
      return resets.flatMap((meters) => upNextItem(lane, meters, resets.length > 1));
    }),
  );
  return items.toSorted((a, b) => a.end - b.end);
}

const upNextLabels = ["Next 24 Hours", "This Week", "Later"] as const;
type UpNextLabel = (typeof upNextLabels)[number];

export interface UpNextGroup {
  readonly label: UpNextLabel;
  readonly items: readonly UpNextItem[];
}

/** Items in time order under Next 24 Hours, This Week and Later. `limit` keeps only the first N items overall. */
export function upNextGroups(
  items: readonly UpNextItem[],
  now: number,
  limit: number | null,
): UpNextGroup[] {
  const kept = limit === null ? items : items.slice(0, limit);
  const buckets: Record<UpNextLabel, UpNextItem[]> = {
    "Next 24 Hours": [],
    "This Week": [],
    Later: [],
  };
  for (const item of kept) {
    const ahead = item.end - now;
    buckets[ahead < day ? "Next 24 Hours" : ahead < 7 * day ? "This Week" : "Later"].push(item);
  }
  return upNextLabels
    .map((label) => ({ label, items: buckets[label] }))
    .filter((group) => group.items.length > 0);
}

export interface RunningLow {
  readonly id: string;
  readonly connection: OverviewConnection;
  readonly meter: MeterWindow;
  readonly used: number;
  readonly tone: Tone;
  readonly caption: Caption;
  /** When the window resets and room returns. */
  readonly back: number;
  readonly inactive: boolean;
}

/** Windows at or past the warn threshold that will reset, the most used first. */
export function runningLow(
  connections: readonly OverviewConnection[],
  now: number,
  lowThreshold: number,
): RunningLow[] {
  const rows: RunningLow[] = [];
  for (const connection of connections) {
    for (const meter of meterWindows(connection, now)) {
      const { used, end } = meter;
      if (meter.unlimited || meter.share || used === null || end === null || end <= now) continue;
      const tone = toneOf(used, lowThreshold);
      const caption = captionOf(used, lowThreshold);
      if (tone === null || tone === "good" || caption === null) continue;
      rows.push({
        id: `${connection.id}:${meter.key}`,
        connection,
        meter,
        used,
        tone,
        caption,
        back: end,
        inactive: isInactive(connection),
      });
    }
  }
  return rows.toSorted((a, b) => b.used - a.used || a.back - b.back);
}

export interface SavedResets {
  readonly connection: OverviewConnection;
  readonly label: string;
  readonly count: number;
  /** Expiries still ahead, soonest first. */
  readonly expiries: readonly number[];
  readonly soon: boolean;
  readonly inactive: boolean;
}

/** Accounts holding banked resets, the one with the earliest expiry first. */
export function savedResets(
  connections: readonly OverviewConnection[],
  now: number,
): SavedResets[] {
  const rows: SavedResets[] = [];
  for (const connection of connections) {
    const banked = bankedOf(connection, now);
    if (banked === null) continue;
    const expiries = banked.expiries.filter((at) => at > now);
    const count = Math.max(banked.count ?? 0, expiries.length);
    if (count === 0) continue;
    const first = expiries[0];
    rows.push({
      connection,
      label: banked.label,
      count,
      expiries,
      soon: first !== undefined && first - now < expiresSoonMs,
      inactive: isInactive(connection),
    });
  }
  return rows.toSorted((a, b) => (a.expiries[0] ?? Infinity) - (b.expiries[0] ?? Infinity));
}

/**
 * Accounts whose name matches another account of the same provider, such as two Codex accounts both called
 * "Personal". The cards show their identity too, so the two can be told apart. Only accounts with an identity count.
 */
export function sharedNames(connections: readonly OverviewConnection[]): ReadonlySet<string> {
  const byName = new Map<string, string[]>();
  for (const connection of connections) {
    if (connection.identity === null) continue;
    const key = `${connection.provider}:${accountName(connection).toLowerCase()}`;
    byName.set(key, [...(byName.get(key) ?? []), connection.id]);
  }
  return new Set([...byName.values()].filter((ids) => ids.length > 1).flat());
}
