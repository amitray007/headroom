import { shortDate } from "@headroom/view-model/time";

export const hour = 3_600_000;
export const day = 24 * hour;

const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const pad = (value: number): string => String(value).padStart(2, "0");

/**
 * Whole hours: "13 h" under a day, "1 day 18 h" and "2 days" from 24 h on. A no-break space joins each number to
 * its unit, so a wrapped line never starts with a lone "h".
 */
export function hoursText(hours: number): string {
  const whole = Math.round(hours);
  if (whole < 24) return `${whole}\u00a0h`;
  const days = Math.floor(whole / 24);
  const rest = whole - days * 24;
  const unit = days === 1 ? "day" : "days";
  return rest === 0 ? `${days}\u00a0${unit}` : `${days}\u00a0${unit} ${rest}\u00a0h`;
}

export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** "15:05". */
export function clockText(at: number): string {
  const date = new Date(at);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "08:00", for an hour of the day. */
export const hourText = (value: number): string => `${pad(value)}:00`;

/** "Thu 22:21"; a date once the weekday would be ambiguous (six days or more ahead): "Oct 24 01:17". Never splits over two lines. */
export function stampOf(at: number, now: number): string {
  const name = at - now >= 6 * day ? shortDate(at) : (dayNames[new Date(at).getDay()] ?? "");
  return `${name} ${clockText(at)}`.replaceAll(" ", "\u00a0");
}

/** "in 5 h", "in 3 days". */
export function untilText(at: number, now: number): string {
  const hours = (at - now) / hour;
  if (hours >= 48) return `in ${Math.round(hours / 24)} days`;
  return hours >= 1 ? `in ${Math.round(hours)} h` : "soon";
}

/** Local midnight of the day holding `at`, moved by whole calendar days, so a clock change never shifts it. */
export function midnightOf(at: number, days = 0): number {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

export const isWeekend = (at: number): boolean => [0, 6].includes(new Date(at).getDay());
