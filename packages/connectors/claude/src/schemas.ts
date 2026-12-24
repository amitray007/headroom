import { z } from "zod";

/** `$CLAUDE_CONFIG_DIR/.credentials.json` as written by Claude Code. */
export const credentialsFileSchema = z
  .object({
    claudeAiOauth: z
      .object({
        accessToken: z.string().min(1),
        refreshToken: z.string().min(1).optional(),
        /** Epoch milliseconds. */
        expiresAt: z.number().optional(),
        scopes: z.array(z.string()).optional(),
        subscriptionType: z.string().optional(),
        rateLimitTier: z.string().optional(),
      })
      .loose(),
  })
  .loose();

export const claudeCredentialSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).nullable(),
  subscriptionType: z.string().nullable(),
  scopes: z.array(z.string()),
});
export type ClaudeCredential = z.infer<typeof claudeCredentialSchema>;

export const profileSchema = z
  .object({
    account: z.object({ uuid: z.string().min(1), email: z.string().optional() }).loose(),
    organization: z
      .object({
        uuid: z.string().optional(),
        name: z.string().optional(),
        /** "claude_max", "claude_pro", "claude_team", "claude_enterprise". */
        organization_type: z.string().nullish(),
        /** "default_claude_max_5x" or "default_claude_max_20x" on a Max-family plan. */
        rate_limit_tier: z.string().nullish(),
      })
      .loose()
      .optional(),
  })
  .loose();
export type ProfileResponse = z.infer<typeof profileSchema>;

/** A refused refresh names its reason as a string or as `error.type`. */
export const refreshErrorSchema = z.object({
  error: z.union([z.string(), z.object({ type: z.string() }).loose()]),
});

export const refreshResponseSchema = z
  .object({
    access_token: z.string().min(1),
    refresh_token: z.string().min(1).optional(),
    expires_in: z.number().optional(),
  })
  .loose();

const windowSchema = z
  .object({ utilization: z.number().nullish(), resets_at: z.string().nullable().optional() })
  .loose();

/** `GET /api/oauth/usage?cedar_ember=1`. Loose: unknown fields stay out of the normalized output. */
export const usageResponseSchema = z
  .object({
    five_hour: windowSchema.nullable().optional(),
    seven_day: windowSchema.nullable().optional(),
    seven_day_sonnet: windowSchema.nullable().optional(),
    /** Each item is parsed on its own by `limitSchema`, so one odd item never fails the usage read. */
    limits: z.array(z.unknown()).nullish(),
    extra_usage: z
      .object({
        is_enabled: z.boolean().optional(),
        /** Minor units; null on the live response while extra usage is disabled. */
        used_credits: z.number().nullable().optional(),
        /** Minor units; null, 0 or absent means no cap. */
        monthly_limit: z.number().nullable().optional(),
        /** The currency of both amounts and its minor-unit digits, read on their own by `extraUsageMoneySchema`. */
        currency: z.unknown().optional(),
        decimal_places: z.unknown().optional(),
      })
      .loose()
      .nullable()
      .optional(),
    /** Cloud-session credit; parsed on its own by `cloudCreditsSchema` so an odd shape never fails the usage read. */
    iguana_necktie: z.unknown().optional(),
    /** Parsed on its own by `cedarEmberSchema`, for the same reason. */
    cedar_ember: z.unknown().optional(),
  })
  .loose();
export type UsageResponse = z.infer<typeof usageResponseSchema>;

/** US dollars and 2 digits when absent or null. An odd value leaves the amounts unknown, not the whole read. */
export const extraUsageMoneySchema = z.object({
  currency: z
    .string()
    .regex(/^[A-Za-z]{3}$/)
    .nullish(),
  decimal_places: z.number().int().min(0).max(8).nullish(),
});

const surfaceSchema = z.union([
  z.string(),
  z.object({ display_name: z.string().nullish() }).loose(),
]);

/** One entry of `limits` in the usage response. */
export const limitSchema = z
  .object({
    kind: z.string().optional(),
    percent: z.number().nullable().optional(),
    resets_at: z.string().nullable().optional(),
    /** Null on the live response for unscoped kinds such as `session`. */
    scope: z
      .object({
        model: z.object({ display_name: z.string().nullish() }).loose().nullish(),
        /** Null on the live response; a name or an object with one is source-inspected at most. */
        surface: surfaceSchema.nullish(),
      })
      .loose()
      .nullish(),
  })
  .loose();
export type Limit = z.infer<typeof limitSchema>;

/** `cedar_ember`: banked reset grants. Its grants are parsed one by one with `grantSchema`. */
export const cedarEmberSchema = z
  .object({ eligible: z.boolean().nullish(), grants: z.array(z.unknown()).nullish() })
  .loose();

/** One reset grant. `id` is the redemption handle; it is never parsed or stored. */
export const grantSchema = z
  .object({
    label: z.string().nullish(),
    resets_total: z.number().nullish(),
    resets_left: z.number().nullish(),
    starts_at: z.string().nullish(),
    paused: z.boolean().nullish(),
    usable_now: z.boolean().nullish(),
    clears: z.array(z.string()).nullish(),
    ends_at: z.string().nullish(),
  })
  .loose();

/**
 * `iguana_necktie` in the usage response: promotional credit for Claude Code cloud sessions, in dollars (not cents).
 * `resets_at` is when it expires, not a recurring reset. Validated 2026-10-08 on a Max account. Older responses used
 * the key for a percent window with no dollar fields; that shape is not credit and is ignored.
 */
export const cloudCreditsSchema = z
  .object({
    limit_dollars: z.number(),
    used_dollars: z.number().nullable().optional(),
    remaining_dollars: z.number().nullable().optional(),
    resets_at: z.string().nullable().optional(),
  })
  .loose();

const trancheSchema = z
  .object({
    remaining_amount_minor_units: z.number().optional(),
    /** Null on purchased credits that never expire. */
    expires_at: z.string().nullable().optional(),
  })
  .loose();

/**
 * `GET /api/oauth/organizations/{org}/prepaid/credits`. `amount` is the whole balance in minor units, promotional
 * credits included. Top-level fields validated 2026-10-08; the tranche element is source-inspected.
 */
export const prepaidCreditsSchema = z
  .object({
    amount: z.number(),
    currency: z.string().min(1),
    balance: z
      .object({
        money: z.object({ exponent: z.number().optional() }).loose().nullable().optional(),
      })
      .loose()
      .nullable()
      .optional(),
    next_expires_at: z.string().nullable().optional(),
    tranches: z.array(trancheSchema).optional(),
    promo_tranches: z.array(trancheSchema).optional(),
  })
  .loose();
