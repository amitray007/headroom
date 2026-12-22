import type { OverviewConnection } from "@headroom/view-model/overview";

import type { Forecast } from "./forecast.ts";
import { day, untilText } from "./format.ts";
import type { AccountSeries, Series } from "./series.ts";

/** Something the owner paid for that is likely to expire unused. */
export interface Waste {
  readonly key: string;
  readonly account: AccountSeries;
  /** When it expires. */
  readonly at: number;
  readonly caption: string;
  readonly value: string;
}

/** Days ahead the list looks. */
export const wasteDays = 7;
/** Percent of a limit that must be left at its reset to count. */
const minUnused = 25;

/** Room expected to be left when a limit resets, and usable reset credits about to expire, soonest first. */
export function wasteOf(
  series: Series,
  forecasts: readonly Forecast[],
  connections: readonly OverviewConnection[],
): Waste[] {
  const { now } = series;
  const until = now + wasteDays * day;
  const limits = forecasts.flatMap((forecast): Waste[] => {
    const { account, projected, end, used } = forecast;
    if (projected === null || end > until || 100 - projected < minUnused) return [];
    return [
      {
        key: account.id,
        account,
        at: end,
        caption: `Resets ${untilText(end, now)} · ${Math.round(100 - used)}% left now`,
        value: `~${Math.round(100 - projected)}% unused`,
      },
    ];
  });
  const credits = series.accounts.flatMap((account): Waste[] => {
    const stored = connections.find((connection) => connection.id === account.id)?.snapshot;
    return (stored?.resetCredits ?? []).flatMap((credit) => {
      const at = credit.expiresAt;
      if (!credit.usable || at === null || at <= now || at > until) return [];
      return [
        {
          key: `${account.id}:${credit.providerCreditId}`,
          account,
          at,
          caption: `Expires ${untilText(at, now)}`,
          value: "1 reset credit",
        },
      ];
    });
  });
  return [...limits, ...credits].toSorted((a, b) => a.at - b.at);
}

/** The next resets with the room each is expected to leave, for when nothing is about to go to waste. */
export function nextResetsOf(forecasts: readonly Forecast[], now: number): Waste[] {
  return forecasts
    .filter((forecast) => forecast.projected !== null)
    .map(({ account, projected, end, used }) => ({
      key: account.id,
      account,
      at: end,
      caption: `Resets ${untilText(end, now)} · ${Math.round(Math.max(0, 100 - used))}% left now`,
      value:
        (projected ?? 100) >= 99.5
          ? "All used"
          : `~${Math.round(100 - (projected ?? 100))}% unused`,
    }))
    .toSorted((a, b) => a.at - b.at);
}
