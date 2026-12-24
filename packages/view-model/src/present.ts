import type { Metric, OverviewConnection, ResetCredit } from "./overview.ts";
import { shortDate } from "./time.ts";

/**
 * Turns one overview connection into the panel the dashboard draws. An unavailable metric is
 * unknown (value null), never zero. A metric the provider says it does not support, or that this
 * account may not read, is left out. Money, credits, percentages and reset counts stay separate.
 */

/** `currency` is money other than dollars; the cell carries its code. */
type AmountUnit = "credits" | "usd" | "count" | "requests" | "currency";

export type Cell =
  | {
      readonly kind: "meter";
      readonly key: string;
      readonly label: string;
      readonly window: string | null;
      /** Name for sentences such as "Claude Weekly Limit Is Running Low". */
      readonly short: string;
      readonly used: number | null;
      readonly unlimited: boolean;
      readonly resetsAt: number | null;
      /** The reset time is behind us and nothing was read since, so `used` is unknown. */
      readonly resetPassed: boolean;
      /** A share of another limit: always read as used, never as room left. */
      readonly share: boolean;
      /** How the caption words the reset: "Resets in" or "Cycle ends in". */
      readonly resetWords: "resets" | "cycle_end" | "not_started";
      readonly decimals: number;
    }
  | {
      readonly kind: "amount";
      readonly key: string;
      readonly label: string;
      readonly window: string | null;
      readonly value: number | null;
      readonly unlimited: boolean;
      readonly unit: AmountUnit;
      /** The currency code, only when `unit` is `currency`. */
      readonly currency?: string;
      readonly decimals: number;
      /** A total the value is part of, already formatted, for example "5.00". */
      readonly of: string | null;
      readonly note: string | null;
      /** A balance held (credits or money left), which the owner's hide-at-zero choice applies to. Spend is not. */
      readonly balance: boolean;
    }
  | {
      readonly kind: "resets";
      readonly key: string;
      readonly label: string;
      readonly window: string;
      /** Null when the provider reported the count as unknown. */
      readonly count: number | null;
      /** Expiry instants of usable resets, soonest first. */
      readonly expiries: readonly number[];
    };

type MeterCell = Extract<Cell, { kind: "meter" }>;
type AmountCell = Extract<Cell, { kind: "amount" }>;

interface Fact {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

export interface BankedGroup {
  readonly name: string | null;
  readonly count: number;
  readonly expiresAt: number;
}

export interface PanelModel {
  readonly cells: readonly Cell[];
  readonly facts: readonly Fact[];
  /** The reset credit the hold-to-confirm button would use: the soonest to expire. */
  readonly hold: { readonly creditId: string; readonly expiresAt: number | null } | null;
  /** Banked resets shown as a compact summary instead of a cell, or null when the account has none to report. */
  readonly banked: {
    readonly count: number;
    readonly label: string;
    /** Expiry instants of usable resets, soonest first. */
    readonly expiries: readonly number[];
    /** Usable resets grouped by what they clear and when they expire, soonest first. Null name: not reported. */
    readonly groups: readonly BankedGroup[];
  } | null;
  /** The meter that best summarises the account, for the accounts table. */
  readonly tightest: {
    readonly label: string;
    readonly used: number;
    readonly resetsAt: number | null;
    readonly resetWords: MeterCell["resetWords"];
  } | null;
  /** For accounts with no meters: the credit balance. */
  readonly balance: {
    readonly label: string;
    readonly value: number;
    readonly unit: string;
  } | null;
}

// ---------- formatting ----------

export function formatNumber(value: number, decimals: number): string {
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatUsd(value: number): string {
  return `$${formatNumber(value, 2)}`;
}

function amountText(value: number, singular: string): string {
  const decimals = Number.isInteger(value) ? 0 : 2;
  return `${formatNumber(value, decimals)} ${value === 1 ? singular : `${singular}s`}`;
}

export function titleCase(text: string): string {
  return text
    .split(/[\s_-]+/)
    .filter((word) => word !== "")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// ---------- metric access ----------

function numberOf(metric: Metric): number | null {
  return metric.availability === "available" ? metric.valueNum : null;
}

/** Rows the provider cannot or may not report are not shown at all. */
function shown(metric: Metric): boolean {
  return metric.availability !== "unsupported" && metric.availability !== "not_authorized";
}

function windowSeconds(scope: string): number | null {
  const match = /^window:(\d+)s$/.exec(scope);
  return match?.[1] === undefined ? null : Number(match[1]);
}

interface Span {
  readonly label: string;
  readonly window: string | null;
  readonly seconds: number | null;
}

function spanOf(scope: string): Span {
  const seconds = scope === "window:weekly" ? 604_800 : windowSeconds(scope);
  if (seconds === 18_000) return { label: "Session", window: "5 hours", seconds };
  if (seconds === 604_800) return { label: "Weekly", window: "7 days", seconds };
  if (seconds === 86_400) return { label: "Daily", window: "24 hours", seconds };
  if (seconds !== null) {
    const hours = seconds / 3600;
    const window = hours < 48 ? `${Math.round(hours)} hours` : `${Math.round(hours / 24)} days`;
    return { label: "Limit", window, seconds };
  }
  return { label: "Limit", window: null, seconds: null };
}

function decimalsFor(used: number | null, provider: OverviewConnection["provider"]): number {
  if (provider === "copilot") return 1;
  return used !== null && used > 0 && used < 1 ? 1 : 0;
}

// ---------- shares ----------

/** Grok reports each product's share of the one weekly pool, which is not a limit of its own. */
export function isShare(provider: OverviewConnection["provider"], key: string): boolean {
  return provider === "grok" && key.startsWith("product.");
}

// ---------- builders ----------

/** The owner's display choices for this account's provider (Settings, Providers). */
export interface PanelDisplay {
  /** Leave the balance figure out while it is exactly zero. */
  readonly hideZeroBalance: boolean;
}

const defaultDisplay: PanelDisplay = { hideZeroBalance: false };

interface Context {
  readonly connection: OverviewConnection;
  readonly now: number;
  readonly display: PanelDisplay;
  readonly metrics: ReadonlyMap<string, Metric>;
  /** Keys a provider rule already turned into a cell or fact. */
  readonly used: Set<string>;
}

function take(context: Context, key: string): Metric | null {
  const metric = context.metrics.get(key);
  if (metric === undefined) return null;
  context.used.add(key);
  return shown(metric) ? metric : null;
}

interface MeterOptions {
  readonly label: string;
  readonly window: string | null;
  readonly short?: string;
  readonly resetWords?: MeterCell["resetWords"];
}

/** A 5-hour session with no reset time and nothing used has not started: the clock starts on first use. */
function resetWordsOf(metric: Metric, words: MeterCell["resetWords"]): MeterCell["resetWords"] {
  const unused = metric.resetsAt === null && numberOf(metric) === 0;
  if (words === "resets" && unused && windowSeconds(metric.scope) === 18_000) return "not_started";
  return words;
}

function meterOf(context: Context, metric: Metric, options: MeterOptions): MeterCell {
  context.used.add(metric.providerMetricKey);
  const unlimited = metric.unlimited === true;
  // The reading belongs to the window that ended, so it says nothing about the new one.
  const resetPassed = metric.resetsAt !== null && metric.resetsAt <= context.now;
  const used = unlimited || resetPassed ? null : numberOf(metric);
  return {
    kind: "meter",
    key: metric.providerMetricKey,
    label: options.label,
    window: options.window,
    short: options.short ?? options.label,
    used,
    unlimited,
    resetsAt: metric.resetsAt,
    resetPassed,
    share: isShare(context.connection.provider, metric.providerMetricKey),
    resetWords: resetWordsOf(metric, options.resetWords ?? "resets"),
    decimals: decimalsFor(used, context.connection.provider),
  };
}

function meterFor(context: Context, key: string, options: MeterOptions): MeterCell[] {
  const metric = take(context, key);
  return metric === null ? [] : [meterOf(context, metric, options)];
}

function amountOf(
  metric: Metric,
  options: {
    label: string;
    window: string | null;
    unit: AmountUnit;
    decimals?: number;
    of?: string | null;
    note?: string | null;
    /** The figure is a balance held, which the hide-at-zero choice applies to. */
    balance?: boolean;
  },
): AmountCell {
  const value = metric.unlimited === true ? null : numberOf(metric);
  return {
    kind: "amount",
    key: metric.providerMetricKey,
    label: options.label,
    window: options.window,
    value,
    unlimited: metric.unlimited === true,
    unit: options.unit,
    decimals: options.decimals ?? (value !== null && Number.isInteger(value) ? 0 : 2),
    of: options.of ?? null,
    note: options.note ?? null,
    balance: options.balance === true,
  };
}

function factOf(key: string, label: string, text: string): Fact {
  return { key, label, value: text };
}

/** A fact for a metric, "Unknown" when the provider did not report a value. */
function factFor(
  context: Context,
  key: string,
  label: string,
  format: (value: number, metric: Metric) => string,
  factKey = key,
): Fact[] {
  const metric = take(context, key);
  if (metric === null) return [];
  if (metric.unlimited === true) return [factOf(factKey, label, "Unlimited")];
  const value = numberOf(metric);
  return [factOf(factKey, label, value === null ? "Unknown" : format(value, metric))];
}

function prettifyKey(key: string): string {
  return titleCase(key.replace(/^grok_/, ""));
}

function byKey(a: { key: string }, b: { key: string }): number {
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

function keysWith(context: Context, prefix: string, suffix: string): string[] {
  return [...context.metrics.keys()]
    .filter((key) => key.startsWith(prefix) && key.endsWith(suffix))
    .toSorted();
}

interface Built {
  meters: MeterCell[];
  others: Cell[];
  facts: Fact[];
  banked?: PanelModel["banked"];
}

/**
 * The claude.ai usage-credit balance as a figure, with the part that lapses first in its caption: "$10.00 expires
 * Nov 4". A zero balance shows unless the owner chose to hide it (see `presentPanel`); unread shows as unknown.
 */
function usageCreditsCell(context: Context): Cell[] {
  const balance = take(context, "prepaid.balance");
  const expiring = take(context, "prepaid.expiring");
  // Only dollars have a figure style; another currency is not guessed into one.
  if (balance === null || balance.unit !== "USD") return [];
  const value = numberOf(balance);
  const soon = expiring === null ? null : numberOf(expiring);
  const until = expiring?.windowEnd ?? null;
  const note =
    value !== null && soon !== null && until !== null
      ? `${formatUsd(soon)} expires ${shortDate(until)}`
      : null;
  return [
    amountOf(balance, {
      label: "Usage Credits",
      window: null,
      unit: "usd",
      decimals: 2,
      note,
      balance: true,
    }),
  ];
}

/**
 * Promotional cloud-session credit: what is left, on a bar of the allowance, with "of $250.00 · expires Nov 5" beneath.
 */
function cloudCreditsCell(context: Context): Cell[] {
  const remaining = take(context, "cloud_credits.remaining");
  const limit = take(context, "cloud_credits.limit");
  if (remaining === null || remaining.unit !== "USD") return [];
  const total = limit === null ? null : numberOf(limit);
  const expires = remaining.windowEnd;
  const parts = [
    total === null || total <= 0 ? null : `of ${formatUsd(total)}`,
    expires === null ? null : `expires ${shortDate(expires)}`,
  ].filter((part) => part !== null);
  return [
    amountOf(remaining, {
      label: "Cloud Credits",
      window: null,
      unit: "usd",
      decimals: 2,
      of: total === null || total <= 0 ? null : formatNumber(total, 2),
      note: parts.length === 0 ? null : parts.join(" · "),
      balance: true,
    }),
  ];
}

interface Inventory {
  /** Null when the provider reported the count as unknown. */
  readonly count: number | null;
  /** Usable resets still ahead of now. */
  readonly live: readonly ResetCredit[];
}

/** The banked resets as of now: an expired one leaves both the list and the count reported before it lapsed. */
function inventoryOf(context: Context, reported: Metric | null): Inventory {
  const usable = (context.connection.snapshot?.resetCredits ?? []).filter(
    (credit) => credit.usable,
  );
  const live = usable.filter(
    (credit) => credit.expiresAt === null || credit.expiresAt > context.now,
  );
  if (reported === null) return { count: live.length, live };
  const count = numberOf(reported);
  const lapsed = usable.length - live.length;
  return { count: count === null ? null : Math.max(0, count - lapsed), live };
}

/** Extra usage in the account's own currency: only dollars get a dollar sign. */
function extraUsageCell(spend: Metric, limit: number | null): AmountCell {
  const dollars = spend.unit === "USD";
  const money = (value: number) =>
    dollars ? formatUsd(value) : `${spend.unit} ${formatNumber(value, 2)}`;
  const cell = amountOf(spend, {
    label: "Extra Usage",
    window: "this month",
    unit: dollars ? "usd" : "currency",
    decimals: 2,
    note: limit === null ? null : `of ${money(limit)}`,
  });
  return dollars ? cell : { ...cell, currency: spend.unit };
}

function claude(context: Context): Built {
  const meters: MeterCell[] = [
    ...meterFor(context, "five_hour", { label: "Session", window: "5 hours" }),
    ...meterFor(context, "seven_day", {
      label: "Weekly",
      window: "all models",
      short: "Weekly",
    }),
  ];
  const scoped = keysWith(context, "limits.", "").map((key) => ({
    key,
    name: key.slice("limits.".length),
  }));
  const scopedNames = new Set(scoped.map((entry) => entry.name.toLowerCase()));
  const models = [...scoped];
  // The older Sonnet bucket duplicates a scoped limit of the same name, so the scoped one wins.
  if (scopedNames.has("sonnet")) context.used.add("seven_day_sonnet");
  else models.push({ key: "seven_day_sonnet", name: "Sonnet" });
  for (const { key, name } of models.toSorted((a, b) => a.name.localeCompare(b.name))) {
    meters.push(
      ...meterFor(context, key, { label: "Weekly", window: name, short: `Weekly ${name}` }),
    );
  }
  const spend = take(context, "extra_usage.used");
  const cap = take(context, "extra_usage.monthly_limit");
  const facts: Fact[] = [];
  const grants = take(context, "reset_grants.available");
  const stored = context.connection.snapshot?.resetCredits ?? [];
  // Display only: no hold, because the Claude connector supports no account action.
  const { count: grantCount, live } = inventoryOf(context, grants);
  const usable = live.filter((grant) => grant.expiresAt !== null);
  // An unreported count is unknown, not zero, so it shows nothing.
  const banked: PanelModel["banked"] =
    (grants === null && stored.length === 0) || grantCount === null
      ? null
      : {
          count: grantCount,
          label: "Reset Grant",
          expiries: usable.map((grant) => grant.expiresAt ?? 0).toSorted((a, b) => a - b),
          groups: bankedGroups(usable),
        };
  const others: Cell[] = [];
  if (spend !== null) {
    const limit = cap === null || cap.unit !== spend.unit ? null : numberOf(cap);
    others.push(extraUsageCell(spend, limit));
  }
  others.push(...usageCreditsCell(context), ...cloudCreditsCell(context));
  return { meters, others, facts, banked };
}

function codex(context: Context): Built {
  const meters: { cell: MeterCell; core: boolean; seconds: number | null }[] = [];
  for (const key of context.metrics.keys()) {
    const core = /^rate_limit\.(primary|secondary)_window$/.test(key);
    const extra = /^additional\.(.+)\.(primary|secondary)_window$/.exec(key);
    if (!core && extra === null) continue;
    const metric = take(context, key);
    if (metric === null) continue;
    const span = spanOf(metric.scope);
    const name = extra?.[1];
    const window =
      name === undefined
        ? span.window
        : span.label === "Session"
          ? `${name} · ${span.window}`
          : name;
    const short = name === undefined ? span.label : `${name} ${span.label}`;
    meters.push({
      cell: meterOf(context, metric, { label: span.label, window, short }),
      core,
      seconds: span.seconds,
    });
  }
  meters.sort(
    (a, b) =>
      Number(b.core) - Number(a.core) ||
      (a.seconds ?? Infinity) - (b.seconds ?? Infinity) ||
      byKey(a.cell, b.cell),
  );
  const others: Cell[] = [];
  const credits = take(context, "credits.balance");
  if (credits !== null) {
    others.push(
      amountOf(credits, {
        label: "Credits",
        window: "balance",
        unit: "credits",
        // The usage response carries no expiry for credits, so say nothing rather than imply none.
        note: null,
        balance: true,
      }),
    );
  }
  const count = take(context, "reset_credits.available_count");
  const banked = context.connection.snapshot?.resetCredits ?? [];
  if (count !== null || banked.length > 0) {
    const inventory = inventoryOf(context, count);
    others.push({
      kind: "resets",
      key: "reset_credits.available_count",
      label: "Reset Credits",
      window: "banked",
      count: inventory.count,
      expiries: inventory.live
        .filter((credit) => credit.expiresAt !== null)
        .map((credit) => credit.expiresAt ?? 0)
        .toSorted((a, b) => a - b),
    });
  }
  return { meters: meters.map((entry) => entry.cell), others, facts: [] };
}

/** Groups resets that share a name and an expiry, soonest first, then by name. */
function bankedGroups(credits: readonly ResetCredit[]): BankedGroup[] {
  const groups = new Map<string, { name: string | null; count: number; expiresAt: number }>();
  for (const credit of credits) {
    const expiresAt = credit.expiresAt ?? 0;
    const name = credit.rawLabel ?? null;
    const key = `${expiresAt}:${name ?? ""}`;
    const group = groups.get(key) ?? { name, count: 0, expiresAt };
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].toSorted(
    (a, b) => a.expiresAt - b.expiresAt || (a.name ?? "").localeCompare(b.name ?? ""),
  );
}

function cursor(context: Context): Built {
  const limit = take(context, "included.limit");
  const cap = limit === null ? null : numberOf(limit);
  // A weekly plan (The X Subscription) names its pools by a window scope; a monthly plan's follow the billing cycle.
  const total = context.metrics.get("included.total_percent");
  const weekly = total !== undefined && windowSeconds(total.scope) !== null;
  const includedWindow = weekly ? "weekly" : "billing cycle";
  const planWindow = cap === null ? includedWindow : `${formatUsd(cap).replace(/\.00$/, "")} plan`;
  const poolLimit = take(context, "team_pool.limit");
  const poolCap = poolLimit === null ? null : numberOf(poolLimit);
  const poolWindow =
    poolCap === null ? "billing cycle" : `${formatUsd(poolCap).replace(/\.00$/, "")} shared`;
  // Every included pool resets at the same moment, and each one says when.
  const includedReset = weekly ? "resets" : "cycle_end";
  const meters = [
    ...meterFor(context, "included.total_percent", {
      label: "Included",
      window: planWindow,
      short: "Included Usage",
      resetWords: includedReset,
    }),
    ...meterFor(context, "included.auto_percent", {
      label: "Auto Pool",
      window: includedWindow,
      resetWords: includedReset,
    }),
    ...meterFor(context, "included.api_percent", {
      label: "API Pool",
      window: includedWindow,
      resetWords: includedReset,
    }),
    // A team seat on a shared allowance: the team's pool, never the member's own included usage.
    ...meterFor(context, "team_pool.used_percent", {
      label: "Team Pool",
      window: poolWindow,
      resetWords: "cycle_end",
    }),
    // Grok Bot has its own allowance with its own reset, apart from the billing-cycle pools above.
    ...meterFor(context, "grok_bot.used_percent", { label: "Grok Bot", window: "weekly" }),
  ];
  const facts: Fact[] = [];
  const spend = take(context, "on_demand.used");
  const onDemandLimit = take(context, "on_demand.limit");
  if (spend !== null) {
    const used = numberOf(spend);
    const max = onDemandLimit === null ? null : numberOf(onDemandLimit);
    facts.push(
      factOf(
        "on_demand.used",
        "On-Demand Spend",
        used === null
          ? "Unknown"
          : max === null
            ? formatUsd(used)
            : `${formatUsd(used)} of ${formatUsd(max)}`,
      ),
    );
  }
  if (total?.windowStart !== null && total?.windowStart !== undefined && total.windowEnd !== null) {
    facts.push(
      factOf(
        "cycle",
        weekly ? "Week" : "Cycle",
        `${shortDate(total.windowStart)} to ${shortDate(total.windowEnd)}`,
      ),
    );
  }
  // The next billing date, where it is not already the cycle end above: a weekly plan still bills monthly.
  const renews = take(context, "billing.renews_at")?.resetsAt ?? null;
  if (
    renews !== null &&
    (total === undefined || shortDate(renews) !== shortDate(total.windowEnd ?? 0))
  )
    facts.push(factOf("billing.renews_at", "Renews", shortDate(renews)));
  return { meters, others: [], facts };
}

function grok(context: Context): Built {
  const meters = meterFor(context, "weekly_pool.used_percent", {
    label: "Weekly Pool",
    window: "7 days",
  });
  for (const key of keysWith(context, "product.", ".used_percent")) {
    const product = key.slice("product.".length, -".used_percent".length);
    meters.push(
      ...meterFor(context, key, {
        label: prettifyKey(product),
        window: "share of pool",
        short: `${prettifyKey(product)} Share`,
      }),
    );
  }
  const facts: Fact[] = [];
  const cap = take(context, "on_demand_cap");
  const used = take(context, "on_demand.used");
  const capValue = cap === null ? null : numberOf(cap);
  const usedValue = used === null ? null : numberOf(used);
  if (cap !== null) {
    facts.push(
      factOf(
        "on_demand_cap",
        "On-Demand",
        capValue === null
          ? "Unknown"
          : capValue === 0
            ? "Off"
            : usedValue === null
              ? `Up to ${amountText(capValue, "credit")}`
              : `${formatNumber(usedValue, 0)} of ${amountText(capValue, "credit")}`,
      ),
    );
  } else if (used !== null) {
    facts.push(
      factOf(
        "on_demand.used",
        "On-Demand Used",
        usedValue === null ? "Unknown" : amountText(usedValue, "credit"),
      ),
    );
  }
  facts.push(
    ...factFor(context, "prepaid_balance", "Prepaid Balance", (n) => amountText(n, "credit")),
  );
  return { meters, others: [], facts };
}

function antigravity(context: Context): Built {
  const groups: [string, string][] = [
    ["gemini", "Gemini"],
    ["3p", "Claude and GPT"],
  ];
  const meters: MeterCell[] = [];
  const spans: [string, string][] = [
    ["5h", "5 hours"],
    ["weekly", "weekly"],
  ];
  for (const [id, label] of groups) {
    for (const [suffix, window] of spans) {
      meters.push(
        ...meterFor(context, `quota.${id}-${suffix}`, {
          label,
          window,
          short: `${label} ${window === "weekly" ? "Weekly" : "5-Hour"}`,
        }),
      );
    }
  }
  return { meters, others: [], facts: [] };
}

const asRequests = (n: number): string => amountText(n, "request");

function copilot(context: Context): Built {
  const meters = meterFor(context, "credits.used_percent", {
    label: "AI Credits",
    window: "monthly",
  });
  const facts = [
    ...factFor(context, "credits.used_count", "Credits Used", (n) => formatNumber(n, 0)),
    ...factFor(context, "extra_usage.count", "Extra Usage", (n) => amountText(n, "credit")),
    ...factFor(context, "chat.used", "Chat", asRequests),
    ...factFor(context, "completions.used", "Completions", asRequests),
  ];
  return { meters, others: [], facts };
}

function vercel(context: Context): Built {
  const others: Cell[] = [];
  const balance = take(context, "credits.balance");
  const total = take(context, "credits.total_used");
  const left = balance === null ? null : numberOf(balance);
  const spent = total === null ? null : numberOf(total);
  if (balance !== null) {
    const sum = left !== null && spent !== null ? formatNumber(left + spent, 2) : null;
    others.push(
      amountOf(balance, {
        label: "Credit Balance",
        window: null,
        unit: "credits",
        decimals: 2,
        of: sum,
        note: sum !== null && spent !== null ? `${formatNumber(spent, 2)} used of ${sum}` : null,
        balance: true,
      }),
    );
  }
  if (total !== null) {
    others.push(
      amountOf(total, {
        label: "Credits Used",
        window: "lifetime",
        unit: "credits",
        decimals: 2,
        note: "On this gateway key",
      }),
    );
  }
  for (const key of keysWith(context, "spend.", "d")) {
    const metric = take(context, key);
    const days = /^spend\.(\d+)d$/.exec(key)?.[1];
    if (metric === null || days === undefined) continue;
    others.push(
      amountOf(metric, { label: "Spend", window: `${days} days`, unit: "usd", decimals: 2 }),
    );
  }
  return { meters: [], others, facts: [] };
}

/** Keys no provider rule claimed still show: percentages as meters, the rest as facts. */
function leftovers(context: Context): Built {
  const meters: MeterCell[] = [];
  const facts: Fact[] = [];
  for (const key of [...context.metrics.keys()].toSorted()) {
    if (context.used.has(key)) continue;
    const metric = take(context, key);
    if (metric === null) continue;
    const label = titleCase(key.replaceAll(".", " "));
    if (metric.kind === "quota_percentage") {
      meters.push(meterOf(context, metric, { label, window: spanOf(metric.scope).window }));
    } else {
      const text =
        metric.unit === "USD"
          ? formatUsd
          : (n: number) => formatNumber(n, Number.isInteger(n) ? 0 : 2);
      facts.push(...factFor(context, key, label, text));
    }
  }
  return { meters, others: [], facts };
}

const builders: Record<OverviewConnection["provider"], (context: Context) => Built> = {
  claude,
  codex,
  cursor,
  grok,
  antigravity,
  copilot,
  vercel_ai_gateway: vercel,
};

/** The meter that stands for the account. These are the totals; other meters are parts of them. */
const primaryKeys: Partial<Record<OverviewConnection["provider"], string>> = {
  claude: "seven_day",
  cursor: "included.total_percent",
  grok: "weekly_pool.used_percent",
};

/** Stands in for the primary meter when it is unknown: a Cursor team seat on a shared pool has no included total. */
export const fallbackPrimaryKeys: Partial<Record<OverviewConnection["provider"], string>> = {
  cursor: "team_pool.used_percent",
};

function holdOf(
  connection: OverviewConnection,
  credits: readonly ResetCredit[],
  now: number,
): PanelModel["hold"] {
  if (!connection.actions.supported.includes("consume_reset_credit")) return null;
  // The soonest-expiring credit that is still live, so the hold always spends the one about to lapse.
  const usable = credits
    .filter((credit) => credit.usable && credit.eligible)
    .filter((credit) => credit.expiresAt === null || credit.expiresAt > now)
    .toSorted(
      (a, b) =>
        (a.expiresAt ?? Infinity) - (b.expiresAt ?? Infinity) ||
        a.providerCreditId.localeCompare(b.providerCreditId),
    );
  const first = usable[0];
  return first === undefined
    ? null
    : { creditId: first.providerCreditId, expiresAt: first.expiresAt };
}

function tightestOf(
  provider: OverviewConnection["provider"],
  meters: readonly MeterCell[],
): PanelModel["tightest"] {
  const candidates = meters.filter((cell) => cell.used !== null && !cell.unlimited && !cell.share);
  const primary =
    candidates.find((cell) => cell.key === primaryKeys[provider]) ??
    candidates.find((cell) => cell.key === fallbackPrimaryKeys[provider]);
  let best = primary;
  if (best === undefined) {
    for (const cell of candidates) {
      if (best === undefined || (cell.used ?? 0) > (best.used ?? 0)) best = cell;
    }
  }
  if (best === undefined || best.used === null) return null;
  return {
    label: best.short,
    used: best.used,
    resetsAt: best.resetsAt,
    resetWords: best.resetWords,
  };
}

/** `now` blanks limits whose reset has passed and drops reset credits that have expired. */
export function presentPanel(
  connection: OverviewConnection,
  now: number,
  display: PanelDisplay = defaultDisplay,
): PanelModel {
  const snapshot = connection.snapshot;
  const context: Context = {
    connection,
    now,
    display,
    metrics: new Map((snapshot?.metrics ?? []).map((metric) => [metric.providerMetricKey, metric])),
    used: new Set(),
  };
  const built = builders[connection.provider](context);
  const rest = leftovers(context);
  const meters = [...built.meters, ...rest.meters];
  // One rule for every balance figure: with the owner's choice on, a balance of exactly zero is left out. An unread
  // balance (null) still shows, so a failed read never looks like an empty one.
  const others = display.hideZeroBalance
    ? built.others.filter((cell) => !(cell.kind === "amount" && cell.balance && cell.value === 0))
    : built.others;
  const cells: Cell[] = [...meters, ...others];
  const facts = [...built.facts, ...rest.facts];
  const balanceCell = cells.find(
    (cell) => cell.kind === "amount" && cell.key === "credits.balance",
  );
  return {
    cells,
    facts,
    banked: built.banked ?? null,
    hold: holdOf(connection, snapshot?.resetCredits ?? [], now),
    tightest: tightestOf(connection.provider, meters),
    balance:
      meters.length === 0 &&
      balanceCell?.kind === "amount" &&
      balanceCell.value !== null &&
      !balanceCell.unlimited
        ? { label: balanceCell.label, value: balanceCell.value, unit: balanceCell.unit }
        : null,
  };
}
