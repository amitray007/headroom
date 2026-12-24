import { z } from "zod";

import {
  currencySchema,
  notificationKindSchema,
  notificationKinds,
  providerSchema,
} from "./enums.ts";

/**
 * The owner-settings document's shape, with no database import so the browser can use it through
 * `contracts.ts`. `settings.ts` re-exports it next to the store that persists it.
 */

/** Refresh Every choices, in minutes. The web and the Mac app offer exactly these. */
export const refreshIntervalOptions = [2, 5, 10, 15, 30] as const;
// One literal list, not a union: JSON Schema gets a plain `enum`, which the Mac contract allows.
export const refreshIntervalMinutesSchema = z.literal(refreshIntervalOptions);
const refreshIntervalMinutes = refreshIntervalMinutesSchema;
const lowThresholdPercent = z.union([z.literal(30), z.literal(20), z.literal(15)]);
const resetLeadDays = z.union([z.literal(1), z.literal(3), z.literal(7)]);
/** History choices, in days. */
export const historyRetentionOptions = [30, 90, 180, 365] as const;
const historyRetentionDays = z.union([
  z.literal(30),
  z.literal(90),
  z.literal(180),
  z.literal(365),
]);

/** Display choices for one provider's accounts. The Providers tab shows a choice only where it applies. */
const providerPrefsSchema = z.object({
  /** Hide the balance figure while it is exactly zero; it shows again once above zero. Default shown. */
  hideZeroBalance: z.boolean(),
});
export type ProviderPrefs = z.infer<typeof providerPrefsSchema>;

/** One boolean per notification kind. Zod checks that every kind is present. */
const kindSwitchesSchema = z.record(notificationKindSchema, z.boolean());
export type KindSwitches = z.infer<typeof kindSwitchesSchema>;

/** Every kind set to one value. */
export function kindSwitches(value: boolean): KindSwitches {
  return kindSwitchesSchema.parse(
    Object.fromEntries(notificationKinds.map((kind) => [kind, value])),
  );
}

export const settingsSchema = z.object({
  limitsView: z.enum(["used", "left"]),
  /** Percent LEFT below which a limit reads "running low". Red stays under 10 percent left. */
  lowThresholdPercent,
  refreshIntervalMinutes,
  timeStyle: z.enum(["countdown", "exact"]),
  clock: z.enum(["24h", "12h"]),
  density: z.enum(["comfortable", "compact"]),
  /** Which Analytics page to show: the current one, or the Rhythm, Forecast and Plan fit reports it replaced (D54). */
  analyticsView: z.enum(["current", "legacy"]),
  /** How the Detailed view sorts when the owner has not picked an order there. Provider and custom orders follow the saved display order. */
  detailedOrder: z.enum(["urgency", "provider", "custom"]),
  /** The Detailed view keeps paused and disconnected accounts at the bottom. */
  keepInactiveLast: z.boolean(),
  /** Currency the Wallet totals in. Null until the owner picks one. */
  walletCurrency: currencySchema.nullable(),
  /** How long refresh history is kept. The newest reading of each account is kept whatever its age. */
  historyRetentionDays,
  /** The owner's half of the account-actions gate; the server flag is the other half. */
  accountActions: z.boolean(),
  /** Send the anonymous daily and opened pings (ADR 0007). On by default; HEADROOM_TELEMETRY=false overrides it. */
  usageStats: z.boolean(),
  /** Per-provider display choices. A provider with no entry uses the defaults. */
  providers: z.partialRecord(providerSchema, providerPrefsSchema),
  notifications: z.object({
    /** One switch per notification kind. Every kind goes to the bell and to each enabled channel. */
    kinds: kindSwitchesSchema,
    /** Limits on 5-hour session windows raise notices. Weekly and other windows always can. */
    includeSessions: z.boolean(),
    /** How many days before a banked reset expires the notice appears. */
    resetLeadDays,
    /** Providers whose notices are silenced. A broken sign-in is still shown. */
    mutedProviders: z.array(providerSchema),
  }),
});
export type Settings = z.infer<typeof settingsSchema>;

/** The keys one change touches. Everything left out keeps the value the server holds. */
export const settingsPatchSchema = z.strictObject({
  ...settingsSchema.omit({ notifications: true }).exactPartial().shape,
  notifications: z
    .strictObject({
      ...settingsSchema.shape.notifications.exactPartial().shape,
      kinds: z.partialRecord(notificationKindSchema, z.boolean()).exactOptional(),
    })
    .exactOptional(),
});
export type SettingsPatch = z.infer<typeof settingsPatchSchema>;

/** The settings after one change. Providers and notification kinds merge entry by entry. */
export function applySettingsPatch(settings: Settings, patch: SettingsPatch): Settings {
  const { notifications, providers, ...rest } = patch;
  return {
    ...settings,
    ...rest,
    providers: { ...settings.providers, ...providers },
    notifications: {
      ...settings.notifications,
      ...notifications,
      kinds: { ...settings.notifications.kinds, ...notifications?.kinds },
    },
  };
}
