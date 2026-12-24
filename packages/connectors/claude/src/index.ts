import { z } from "zod";

import {
  cliAvailability,
  type BeginConnectOptions,
  type Capability,
  type ClassifiedError,
  type CollectResult,
  type ConnectProgress,
  type Connector,
  ConnectorError,
  type DisconnectResult,
  type Identity,
  type LoginRunner,
  type MetricObservation,
  type RefreshResult,
  type ResetCreditObservation,
  type StoredCredential,
  type SubmitInput,
  awaitCliStep,
  classified,
  classifyUnknown,
  finishCliLogin,
  hasAnyKey,
  parseDate,
  retryAfterMs,
  throwForStatus,
  timeoutFetch,
} from "@headroom/core";

import {
  cli,
  clientId,
  oauthHeaders,
  prepaidCreditsUrl,
  profileUrl,
  scopes,
  tokenUrl,
  usageUrl,
} from "./endpoints.ts";
import {
  cedarEmberSchema,
  claudeCredentialSchema,
  cloudCreditsSchema,
  credentialsFileSchema,
  extraUsageMoneySchema,
  grantSchema,
  limitSchema,
  prepaidCreditsSchema,
  profileSchema,
  refreshErrorSchema,
  refreshResponseSchema,
  usageResponseSchema,
  type ClaudeCredential,
  type Limit,
  type ProfileResponse,
  type UsageResponse,
} from "./schemas.ts";

export const claudeConnectorVersion = "0.4.2";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ClaudeConnectorOptions {
  readonly runner: LoginRunner;
  readonly fetch?: FetchLike;
  readonly claudeBinary?: string;
  readonly now?: () => number;
}

/** A usage reply that names none of these is not a reading. */
const mainUsageParts = ["five_hour", "seven_day", "limits"];

const privateStateSchema = z.object({ attemptId: z.string() });

/** Turn Claude Code's `.credentials.json` into a stored credential. */
export function credentialFromCredentialsFile(contents: string): StoredCredential {
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new ConnectorError("invalid_response", "the pasted file is not JSON");
  }
  const file = credentialsFileSchema.safeParse(parsed);
  if (!file.success)
    throw new ConnectorError("invalid_response", "the file is not a Claude Code .credentials.json");
  const oauth = file.data.claudeAiOauth;
  const credential: ClaudeCredential = {
    accessToken: oauth.accessToken,
    refreshToken: oauth.refreshToken ?? null,
    subscriptionType: oauth.subscriptionType ?? null,
    scopes: oauth.scopes ?? [],
  };
  return { secret: credential, expiresAt: oauth.expiresAt ?? null };
}

/**
 * The CLI prints "visit: <authorize url>" and then waits for a pasted code. CLI 2.1.286 used claude.com/cai; 2.1.332
 * uses claude.ai and may wrap the URL in an OSC 8 hyperlink, so the match stops at the first control character.
 */
export function parseAuthorizeUrl(output: string): string | null {
  return (
    /https:\/\/(?:claude\.com\/cai|claude\.ai)\/oauth\/authorize\?[^\s\p{Cc}]+/u.exec(
      output,
    )?.[0] ?? null
  );
}

/** What the CLI expects on stdin: the displayed `code#state`, or the same two values taken from a redirected URL. */
export function codeFromInput(input: SubmitInput): string | null {
  if (input.kind === "code") return input.value.trim();
  if (input.kind !== "redirect") return null;
  try {
    const url = new URL(input.value.trim());
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code) return null;
    return state ? `${code}#${state}` : code;
  } catch {
    return null;
  }
}

export function createClaudeConnector(options: ClaudeConnectorOptions): Connector {
  const http: FetchLike = options.fetch ?? timeoutFetch();
  const now = options.now ?? (() => Date.now());
  const runner = options.runner;

  const finishLogin = (attemptId: string): Promise<ConnectProgress> =>
    finishCliLogin(runner, attemptId, {
      parse: credentialFromCredentialsFile,
      pollAfterMs: 2000,
      expiredMessage: "the sign-in timed out",
    });

  return {
    provider: "claude",
    version: claudeConnectorVersion,
    interface: "private",
    supportedMethods: ["cli_login", "import"],

    methodAvailability: (method) =>
      cliAvailability(method, cli.command[0], options.claudeBinary ?? cli.command[0]),

    async beginConnect(begin: BeginConnectOptions): Promise<ConnectProgress> {
      if (begin.method === "import") {
        return {
          status: "next_step",
          nextStep: {
            kind: "paste_file",
            expectedFileName: ".credentials.json",
            // macOS keeps the sign-in in the Keychain; the item also holds other tools' MCP tokens, so jq keeps only Claude's.
            hint: "On a Mac, run `security find-generic-password -s \"Claude Code-credentials\" -w | jq -c '{claudeAiOauth}' | pbcopy` and paste. Elsewhere, paste ~/.claude/.credentials.json.",
          },
          privateState: { attemptId: begin.attemptId },
        };
      }
      runner.start({
        attemptId: begin.attemptId,
        command: [options.claudeBinary ?? cli.command[0], ...cli.command.slice(1)],
        homeVariable: cli.homeVariable,
        credentialFile: cli.credentialFile,
        timeoutMs: Math.min(cli.timeoutMs, Math.max(1000, begin.expiresAt - now())),
      });
      const result = await awaitCliStep(runner, begin.attemptId, {
        parse: parseAuthorizeUrl,
        now,
        timeoutMs: 30_000,
        missing: "claude did not print an authorization URL",
      });
      if ("error" in result) return { status: "error", error: result.error };
      const url = result.step;
      // The CLI also runs a loopback callback listener. It cannot receive a browser on another
      // device, and the runner's browser shim stops it opening one on the server, but if the
      // CLI ever completes on its own the next poll must notice the credentials file.
      return {
        status: "next_step",
        nextStep: {
          kind: "paste_redirect",
          url,
          expiresAt: begin.expiresAt,
          accepts: "url_or_code",
        },
        privateState: { attemptId: begin.attemptId },
        pollAfterMs: 2000,
      };
    },

    async submitInput(privateState: unknown, input: SubmitInput): Promise<ConnectProgress> {
      if (input.kind === "file") {
        try {
          return {
            status: "credentials",
            credential: credentialFromCredentialsFile(input.contents),
          };
        } catch (error) {
          return { status: "error", error: classifyUnknown(error) };
        }
      }
      const parsed = privateStateSchema.safeParse(privateState);
      const code = codeFromInput(input);
      if (!parsed.success || !code) {
        return {
          status: "error",
          error: classified("invalid_response", "expected the code from the authorization page"),
        };
      }
      try {
        runner.write(parsed.data.attemptId, code);
      } catch {
        return {
          status: "error",
          error: classified("approval_expired", "the sign-in process is gone"),
        };
      }
      // The CLI exchanges the code and writes the credentials file; the next poll picks it up.
      await Bun.sleep(500);
      const progress = await finishLogin(parsed.data.attemptId);
      return progress.status === "waiting" ? { ...progress, pollAfterMs: 1000 } : progress;
    },

    pollConnect(privateState: unknown): Promise<ConnectProgress> {
      const parsed = privateStateSchema.safeParse(privateState);
      if (!parsed.success)
        return Promise.resolve({
          status: "error",
          error: classified("internal_error", "attempt state missing"),
        });
      return finishLogin(parsed.data.attemptId);
    },

    async cancelConnect(privateState: unknown): Promise<void> {
      const parsed = privateStateSchema.safeParse(privateState);
      if (parsed.success) await runner.cleanup(parsed.data.attemptId);
    },

    async identity(credential: StoredCredential): Promise<Identity> {
      const secret = claudeCredentialSchema.parse(credential.secret);
      const profile = await readProfile(http, secret.accessToken);
      return {
        providerAccountId: profile.account.uuid,
        workspaceId: profile.organization?.uuid ?? null,
        label: labelFrom(profile, secret),
        assurance: "strong",
      };
    },

    capabilities(): Promise<readonly Capability[]> {
      const sourceInspected = {
        interface: "private" as const,
        evidenceLevel: "source_inspected" as const,
      };
      const validated = { interface: "private" as const, evidenceLevel: "validated" as const };
      return Promise.resolve([
        { metricOrAction: "five_hour", availability: "available", ...validated },
        { metricOrAction: "seven_day", availability: "available", ...validated },
        { metricOrAction: "limits.weekly_scoped", availability: "available", ...validated },
        {
          metricOrAction: "extra_usage",
          availability: "available",
          ...sourceInspected,
          reason: "collected while extra usage is switched on for the account",
        },
        {
          metricOrAction: "prepaid.balance",
          availability: "available",
          ...validated,
          reason:
            "claude.ai usage credits, promotional included; not the Console API credits. The tranche shape is source-inspected",
        },
        {
          metricOrAction: "cloud_credits",
          availability: "available",
          ...validated,
          reason: "promotional cloud-session credit in dollars, while the account has a grant",
        },
        {
          metricOrAction: "reset_grants",
          availability: "available",
          ...validated,
          reason: "count validated; the grant element shape is source-inspected",
        },
        {
          metricOrAction: "reset_grants.redeem",
          availability: "unsupported",
          ...sourceInspected,
          reason: "no documented action",
        },
      ]);
    },

    async collect(credential: StoredCredential, identity: Identity): Promise<CollectResult> {
      const secret = claudeCredentialSchema.parse(credential.secret);
      const response = await http(usageUrl, { headers: oauthHeaders(secret.accessToken) });
      throwForStatus(response, "usage");
      const body: unknown = await response.json().catch(() => null);
      const usage = usageResponseSchema.safeParse(body);
      if (!usage.success || !hasAnyKey(body, mainUsageParts))
        throw new ConnectorError("invalid_response", "usage response shape changed");
      const observedAt = now();
      const { metrics, resetCredits, failures } = metricsFrom(usage.data, observedAt);
      const organization = identity.workspaceId;
      if (organization !== null) {
        try {
          metrics.push(
            ...(await prepaidMetrics(http, secret.accessToken, organization, observedAt)),
          );
        } catch (error) {
          const failure = classifyUnknown(error);
          // The balance is one figure among many: a failed read never asks for a reconnect.
          failures.push(
            failure.class === "definitive"
              ? { ...failure, category: "permission_denied", class: "capability" }
              : failure,
          );
          metrics.push({
            providerMetricKey: "prepaid.balance",
            kind: "currency_balance",
            scope: "account",
            valueText: null,
            unit: "USD",
            availability: failure.class === "transient" ? "temporarily_unavailable" : "unknown",
            interface: "private",
          });
        }
      }
      const label = await currentLabel(http, secret);
      return { observedAt, metrics, resetCredits, failures, ...(label && { label }) };
    },

    async refresh(credential: StoredCredential): Promise<RefreshResult> {
      const secret = claudeCredentialSchema.parse(credential.secret);
      if (!secret.refreshToken) return { status: "not_refreshable" };
      let response: Response;
      try {
        response = await http(tokenUrl, {
          method: "POST",
          headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            grant_type: "refresh_token",
            refresh_token: secret.refreshToken,
            client_id: clientId,
            scope: scopes,
          }),
        });
      } catch {
        return {
          status: "transient",
          error: classified("provider_unavailable", "token endpoint unreachable"),
        };
      }
      if (response.ok) {
        const parsed = refreshResponseSchema.safeParse(await response.json().catch(() => null));
        if (!parsed.success)
          return {
            status: "transient",
            error: classified("invalid_response", "refresh response shape changed"),
          };
        const next: ClaudeCredential = {
          accessToken: parsed.data.access_token,
          refreshToken: parsed.data.refresh_token ?? secret.refreshToken,
          subscriptionType: secret.subscriptionType,
          scopes: secret.scopes,
        };
        const expiresAt =
          parsed.data.expires_in === undefined ? null : now() + parsed.data.expires_in * 1000;
        return { status: "refreshed", credential: { secret: next, expiresAt } };
      }
      // A proxy or firewall also answers 403, so that status alone says nothing about the token.
      if (
        response.status === 400 ||
        response.status === 401 ||
        (response.status === 403 && (await namesInvalidGrant(response)))
      ) {
        return {
          status: "rejected",
          error: classified("authentication_required", `refresh rejected: ${response.status}`),
        };
      }
      if (response.status === 429)
        return {
          status: "transient",
          error: classified("rate_limited", "token endpoint rate limited", retryAfterMs(response)),
        };
      return {
        status: "transient",
        error: classified("provider_unavailable", `token endpoint returned ${response.status}`),
      };
    },

    disconnect(): Promise<DisconnectResult> {
      return Promise.resolve("local_only");
    },

    classify: classifyUnknown,
  };
}

async function namesInvalidGrant(response: Response): Promise<boolean> {
  const body = refreshErrorSchema.safeParse(await response.json().catch(() => null));
  if (!body.success) return false;
  const { error } = body.data;
  return (typeof error === "string" ? error : error.type) === "invalid_grant";
}

interface UsageReading {
  readonly metrics: MetricObservation[];
  readonly resetCredits: ResetCreditObservation[];
  readonly failures: ClassifiedError[];
}

function metricsFrom(usage: UsageResponse, observedAt: number): UsageReading {
  const limits = (usage.limits ?? []).map((item) => limitSchema.safeParse(item));
  const scoped = limits.flatMap((item) =>
    item.success && item.data.kind === "weekly_scoped" ? [item.data] : [],
  );
  const grants = resetGrants(usage.cedar_ember, modelNames(scoped), observedAt);
  return {
    metrics: [
      ...windowMetrics(usage),
      ...scoped.map(scopedLimitMetric),
      ...extraUsageMetrics(usage.extra_usage),
      ...grants.metrics,
      ...cloudCreditMetrics(usage.iguana_necktie),
    ],
    resetCredits: grants.resetCredits,
    failures: [
      ...limits.filter((item) => !item.success).map(() => unreadable("a usage limit")),
      ...grants.failures,
    ],
  };
}

function unreadable(what: string): ClassifiedError {
  return classified("invalid_response", `${what} was unreadable`);
}

function windowMetrics(usage: UsageResponse): MetricObservation[] {
  const windows: [string, string, UsageResponse["five_hour"]][] = [
    ["five_hour", "window:18000s", usage.five_hour],
    ["seven_day", "window:604800s", usage.seven_day],
    ["seven_day_sonnet", "window:604800s", usage.seven_day_sonnet],
  ];
  // Absent: not in this response. Null: the bucket does not apply to this account (validated
  // 2026-10-01 for the model buckets). Neither is a metric; an object without utilization is unknown.
  return windows.flatMap(([key, scope, window]) =>
    window ? [percentMetric(key, scope, window.utilization, window.resets_at)] : [],
  );
}

/** Named by its model, else its surface, so two limits without a model keep their own meters. */
function scopedLimitMetric(limit: Limit): MetricObservation {
  const surface = limit.scope?.surface;
  const surfaceName = typeof surface === "string" ? surface : surface?.display_name;
  const name = limit.scope?.model?.display_name ?? surfaceName ?? "scoped";
  return percentMetric(`limits.${name}`, "window:604800s", limit.percent, limit.resets_at);
}

function modelNames(limits: readonly Limit[]): string[] {
  return limits.flatMap((limit) => limit.scope?.model?.display_name ?? []);
}

/** JSON null and a missing field both mean the provider gave no number. */
function percentMetric(
  key: string,
  scope: string,
  percent: number | null | undefined,
  resetsAt: string | null | undefined,
): MetricObservation {
  const known = percent ?? undefined;
  return {
    providerMetricKey: key,
    kind: "quota_percentage",
    scope,
    valueText: known === undefined ? null : String(known),
    unit: "percent",
    resetsAt: parseDate(resetsAt),
    availability: known === undefined ? "unknown" : "available",
    interface: "private",
  };
}

/**
 * Extra usage switched off on the account is not missing data: no spend metric is emitted and the connection stays
 * ready. The capability row says when the metric appears. Amounts keep the account's currency.
 */
function extraUsageMetrics(extra: UsageResponse["extra_usage"]): MetricObservation[] {
  if (extra?.is_enabled !== true) return [];
  const money = extraUsageMoneySchema.safeParse(extra);
  const unit = money.data?.currency?.toUpperCase() ?? "USD";
  const exponent = money.data?.decimal_places ?? 2;
  const used = money.success ? (extra.used_credits ?? undefined) : undefined;
  const limit = money.success ? (extra.monthly_limit ?? undefined) : undefined;
  const metrics: MetricObservation[] = [
    {
      providerMetricKey: "extra_usage.used",
      kind: "spend",
      scope: "month",
      valueText: used === undefined ? null : majorUnits(used, exponent),
      unit,
      availability: used === undefined ? "unknown" : "available",
      interface: "private",
    },
  ];
  if (limit !== undefined && limit > 0) {
    metrics.push({
      providerMetricKey: "extra_usage.monthly_limit",
      kind: "spending_cap",
      scope: "month",
      valueText: majorUnits(limit, exponent),
      unit,
      availability: "available",
      interface: "private",
    });
  }
  return metrics;
}

function resetInventory(total: number | null): MetricObservation {
  return {
    providerMetricKey: "reset_grants.available",
    kind: "reset_inventory",
    scope: "account",
    valueText: total === null ? null : String(total),
    unit: "resets",
    availability: total === null ? "unknown" : "available",
    interface: "private",
  };
}

/**
 * An ineligible response (seen with ineligible_reason "surface" for the Claude Code sign-in) withholds the grants
 * rather than reporting none, so emit no count: an unavailable figure is unknown, not zero.
 */
function resetGrants(
  block: unknown,
  scopedModels: readonly string[],
  observedAt: number,
): UsageReading {
  const none: UsageReading = { metrics: [], resetCredits: [], failures: [] };
  if (block === undefined || block === null) return none;
  const cedar = cedarEmberSchema.safeParse(block);
  if (!cedar.success)
    return { ...none, metrics: [resetInventory(null)], failures: [unreadable("the reset grants")] };
  if (cedar.data.eligible !== true) return none;
  const resetCredits: ResetCreditObservation[] = [];
  const failures: ClassifiedError[] = [];
  let total = 0;
  let unknownCount = false;
  for (const [index, item] of (cedar.data.grants ?? []).entries()) {
    const grant = grantSchema.safeParse(item);
    if (!grant.success) {
      unknownCount = true;
      failures.push(unreadable("a reset grant"));
      continue;
    }
    const { resets_left, starts_at, ends_at, paused, clears, label } = grant.data;
    const left = resets_left ?? undefined;
    const startsAt = parseDate(starts_at);
    const endsAt = parseDate(ends_at);
    const active =
      paused !== true &&
      (startsAt === null || startsAt <= observedAt) &&
      (endsAt === null || endsAt > observedAt);
    // A missing count is unknown, not zero. It only blurs the total when the grant could count at all.
    if (left === undefined && active) unknownCount = true;
    const usable = active && left !== undefined && left >= 1;
    if (usable) total += left;
    resetCredits.push({
      providerCreditId: `grant-${index}`,
      eligible: true,
      usable,
      expiresAt: endsAt,
      rawLabel:
        grantScope(clears, scopedModels) ??
        label ??
        (left === undefined ? "count unknown" : `${left} left`),
    });
  }
  return { metrics: [resetInventory(unknownCount ? null : total)], resetCredits, failures };
}

/**
 * Names the limit a grant clears, in the meters' words: "Weekly" when it clears the all-models week, or "Weekly
 * Fable" when it clears only `seven_day_overage_included` and the account has one scoped weekly limit, the model
 * launch grants seen on 2026-12-11. Null when the windows say nothing familiar.
 */
function grantScope(
  clears: readonly string[] | null | undefined,
  scopedModels: readonly string[],
): string | null {
  if (!clears) return null;
  if (clears.includes("seven_day")) return "Weekly";
  const [model] = scopedModels;
  if (clears.includes("seven_day_overage_included") && scopedModels.length === 1 && model)
    return `Weekly ${model}`;
  return null;
}

/**
 * Promotional cloud-session credit: what is left, and the allowance it came with. The expiry rides on the remaining
 * figure. A block without dollar fields is not credit and gives nothing.
 */
function cloudCreditMetrics(block: unknown): MetricObservation[] {
  const parsed = cloudCreditsSchema.safeParse(block);
  if (!parsed.success) return [];
  const credit = parsed.data;
  const used = credit.used_dollars ?? undefined;
  const remaining =
    credit.remaining_dollars ??
    (used === undefined ? undefined : Math.max(0, credit.limit_dollars - used));
  const expiresAt = parseDate(credit.resets_at);
  return [
    {
      providerMetricKey: "cloud_credits.remaining",
      kind: "currency_balance",
      scope: "account",
      valueText: remaining === undefined ? null : remaining.toFixed(2),
      unit: "USD",
      windowEnd: expiresAt,
      availability: remaining === undefined ? "unknown" : "available",
      interface: "private",
    },
    {
      providerMetricKey: "cloud_credits.limit",
      kind: "currency_balance",
      scope: "account",
      valueText: credit.limit_dollars.toFixed(2),
      unit: "USD",
      windowEnd: expiresAt,
      availability: "available",
      interface: "private",
    },
  ];
}

/**
 * The claude.ai usage-credit balance, and the part of it that expires first. An organization without a
 * usage-credit pool (403 or 404) gives no metric, like extra usage switched off.
 */
async function prepaidMetrics(
  http: FetchLike,
  accessToken: string,
  organization: string,
  observedAt: number,
): Promise<MetricObservation[]> {
  const response = await http(prepaidCreditsUrl(organization), {
    headers: { ...oauthHeaders(accessToken), "x-organization-uuid": organization },
  });
  if (response.status === 403 || response.status === 404) return [];
  throwForStatus(response, "prepaid credits");
  const parsed = prepaidCreditsSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success)
    throw new ConnectorError("invalid_response", "prepaid credits response shape changed");
  const credits = parsed.data;
  const exponent = credits.balance?.money?.exponent ?? 2;
  const unit = credits.currency.toUpperCase();
  const metrics: MetricObservation[] = [
    {
      providerMetricKey: "prepaid.balance",
      kind: "currency_balance",
      scope: "account",
      valueText: majorUnits(credits.amount, exponent),
      unit,
      availability: "available",
      interface: "private",
    },
  ];
  const expiresAt = parseDate(credits.next_expires_at);
  if (expiresAt !== null && expiresAt > observedAt) {
    // Every tranche, purchased or promotional, that lapses at that soonest instant.
    let expiring = 0;
    for (const tranche of [...(credits.tranches ?? []), ...(credits.promo_tranches ?? [])]) {
      if (parseDate(tranche.expires_at) === expiresAt)
        expiring += tranche.remaining_amount_minor_units ?? 0;
    }
    if (expiring > 0)
      metrics.push({
        providerMetricKey: "prepaid.expiring",
        kind: "currency_balance",
        scope: "account",
        valueText: majorUnits(expiring, exponent),
        unit,
        windowEnd: expiresAt,
        availability: "available",
        interface: "private",
      });
  }
  return metrics;
}

async function readProfile(http: FetchLike, accessToken: string): Promise<ProfileResponse> {
  const response = await http(profileUrl, { headers: oauthHeaders(accessToken) });
  throwForStatus(response, "profile");
  const profile = profileSchema.safeParse(await response.json().catch(() => null));
  if (!profile.success)
    throw new ConnectorError("invalid_response", "profile response shape changed");
  return profile.data;
}

// Anthropic renamed Max 20x to Ultra on 2026-10-30. Claude Code 2.1.326 still reports Ultra as `claude_max` with
// this tier, and its credential file says only "max" for both Max plans.
const ultraTier = "default_claude_max_20x";

/** The organization types Claude Code maps to a plan; any other type keeps the credential's own plan. */
const plansByOrganizationType = new Map([
  ["claude_pro", "pro"],
  ["claude_max", "max"],
  ["claude_team", "team"],
  ["claude_enterprise", "enterprise"],
]);

function planFrom(profile: ProfileResponse, fallback: string | null): string | null {
  const plan = plansByOrganizationType.get(profile.organization?.organization_type ?? "");
  if (plan === "max" && profile.organization?.rate_limit_tier === ultraTier) return "ultra";
  return plan ?? fallback;
}

function labelFrom(profile: ProfileResponse, secret: ClaudeCredential): string {
  const plan = planFrom(profile, secret.subscriptionType);
  return [profile.account.email ?? "Claude", plan ? `(${plan})` : ""].filter(Boolean).join(" ");
}

/**
 * The label with the plan as the profile names it now. Null keeps the stored label: a failed read, or a profile with no
 * email, which would otherwise replace the stored email with the generic "Claude".
 */
async function currentLabel(http: FetchLike, secret: ClaudeCredential): Promise<string | null> {
  try {
    const profile = await readProfile(http, secret.accessToken);
    return profile.account.email === undefined ? null : labelFrom(profile, secret);
  } catch {
    return null;
  }
}

function majorUnits(minor: number, exponent: number): string {
  return (minor / 10 ** exponent).toFixed(exponent);
}
