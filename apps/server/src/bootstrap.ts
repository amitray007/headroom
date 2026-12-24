import type { Database } from "bun:sqlite";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import {
  AccountEventService,
  AccountEventStore,
  ActionService,
  ActionStore,
  AttemptStore,
  AutomationStore,
  AutoResetService,
  CliLoginRunner,
  type Auth,
  baseUrl,
  CollectionService,
  type Config,
  ChannelStore,
  ConnectionStore,
  type Connector,
  type ConnectorRegistry,
  ConnectService,
  createAuth,
  CredentialStore,
  crypto,
  type Db,
  DeliveryStore,
  LeaseStore,
  openDatabase,
  OrderStore,
  type Provider,
  NoticeReadStore,
  SettingsStore,
  SnapshotStore,
  splitLabel,
  upgradeIdentities,
  WalletStore,
} from "@headroom/core";

import { ExchangeRateService } from "./exchange-rates.ts";
import { type DeriveNotifications, NotificationDispatcher } from "./notify/dispatcher.ts";
import type { Fetch } from "./notify/http.ts";
import { overviewConnections } from "./overview-model.ts";
import { deriveNotifications, expiringTopUps } from "@headroom/view-model/notifications";

import { PairingService } from "./pairing.ts";
import { createRegistry } from "./registry.ts";
import { ReleaseNotice } from "./release-notice.ts";
import {
  fileWatermark,
  loadOrCreateInstallId,
  TelemetryService,
  type TelemetryOptions,
} from "./telemetry.ts";
import { RefreshCalibration } from "./refresh-calibration.ts";
import { activityFacts } from "./telemetry-facts.ts";
import { detectInstall } from "./update.ts";
import { version } from "./version.ts";

export const databaseFile = (dataDir: string): string => join(dataDir, "headroom.db");

/** Everything the routes need, built once at start or once per test. */
export interface AppContext {
  readonly config: Config;
  readonly db: Db;
  /** Raw handle for pragmas and migration inspection. Routes use `db`. */
  readonly sqlite: Database;
  readonly keyring: crypto.Keyring;
  readonly auth: Auth;
  readonly credentials: CredentialStore;
  readonly leases: LeaseStore;
  readonly attempts: AttemptStore;
  readonly connections: ConnectionStore;
  readonly snapshots: SnapshotStore;
  readonly settings: SettingsStore;
  /** Each account's refresh interval, calibrated from its slow-downs (ADR 0008). */
  readonly refreshCalibration: RefreshCalibration;
  /** Which notices the owner has read, shared by the dashboard and the apps. */
  readonly noticeReads: NoticeReadStore;
  /** Device pairings for the Mac app; in memory only (D48). */
  readonly pairings: PairingService;
  readonly order: OrderStore;
  readonly wallet: WalletStore;
  /** Account events the collector noticed, and the owner's automation settings (ADR 0003). */
  readonly accountEvents: AccountEventStore;
  readonly automation: AutomationStore;
  readonly registry: ConnectorRegistry;
  readonly runner: CliLoginRunner;
  readonly connect: ConnectService;
  readonly collection: CollectionService;
  readonly actions: ActionService;
  /** Evaluates each account's auto-reset rule after a collection that succeeded. */
  readonly autoReset: AutoResetService;
  readonly channels: ChannelStore;
  readonly deliveries: DeliveryStore;
  readonly dispatcher: NotificationDispatcher;
  /** The Wallet's exchange rates, fetched from the ECB via Frankfurter. Started in index.ts, like the scheduler. */
  readonly exchangeRates: ExchangeRateService;
  /** Anonymous usage pings (ADR 0007). Started in index.ts; routes mark what the owner opened. */
  readonly telemetry: TelemetryService;
  /** The newest release, for the dashboard's update notice. */
  readonly releases: ReleaseNotice;
  /** Outgoing HTTP for notification senders and exchange rates. */
  readonly fetch: Fetch;
  /** Origins allowed for CORS, Better Auth and frame-ancestors. Always includes the base URL. */
  readonly trustedOrigins: readonly string[];
  readonly now: () => Date;
  readonly log: (level: "debug" | "info" | "warn" | "error", message: string) => void;
}

export interface BootstrapOptions {
  readonly config: Config;
  /** Override the database path; tests pass ":memory:". */
  readonly databasePath?: string;
  /** Override the keyring; tests pass a generated one so no key file is touched. */
  readonly keyring?: crypto.Keyring;
  /** Override the auth secret; tests pass one so no secret file is touched. */
  readonly authSecret?: string;
  /** Tests disable Better Auth rate limiting; production never passes this. */
  readonly rateLimit?: boolean;
  /** Every connector the build knows about; the config decides which are enabled. Receives the runner. */
  readonly connectors?: readonly Connector[] | ((runner: CliLoginRunner) => readonly Connector[]);
  /** Outgoing HTTP for notification senders and exchange rates; tests pass a fake so no network is used. */
  readonly fetch?: Fetch;
  /** Builds notification events from the overview. */
  readonly derive?: DeriveNotifications;
  /** Override the PostHog project key; tests pass "" so nothing reaches PostHog. */
  readonly telemetryKey?: string;
  /** Override the install ID and watermark files; tests keep them in memory. */
  readonly telemetryState?: Pick<TelemetryOptions, "installId" | "watermark">;
  readonly now?: () => Date;
  readonly log?: AppContext["log"];
}

/**
 * Load or create the master key and auth secret, open the database, and build the stores.
 * Secret files are created with mode 0600 on first run and never regenerated after that.
 */
export function bootstrap(options: BootstrapOptions): AppContext {
  const { config } = options;
  const baseLog = options.log ?? (() => undefined);
  // Error lines are also counted by class for the usage stats, once the service exists below.
  const errors: { count?: (message: string) => void } = {};
  const log: AppContext["log"] = (level, message) => {
    baseLog(level, message);
    if (level === "error") errors.count?.(message);
  };
  const databasePath = options.databasePath ?? databaseFile(config.dataDir);
  // The database holds sessions and sealed credentials: only the app user may list its folder.
  if (databasePath !== ":memory:")
    mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 });
  // Opened before the keys so a missing master key can be checked against what the database holds.
  const { db, sqlite } = openDatabase({ path: databasePath });
  const keyring =
    options.keyring ??
    crypto.createKeyring({
      1: crypto.parseKeyHex(
        loadOrCreateSecretFile(config.masterKeyFile, crypto.generateKeyHex, log, "master key", {
          variable: "HEADROOM_MASTER_KEY_FILE",
          inUse: () => holdsEncryptedData(sqlite),
        }),
      ),
    });
  const authSecret =
    options.authSecret ??
    loadOrCreateSecretFile(config.authSecretFile, crypto.generateKeyHex, log, "auth secret");
  const origin = baseUrl(config);
  const trustedOrigins = [...new Set([origin, ...config.trustedOrigins])];
  const now = options.now ?? (() => new Date());
  const credentials = new CredentialStore(db, keyring);
  const leases = new LeaseStore(db, now);
  const attempts = new AttemptStore(db, keyring, now);
  const connections = new ConnectionStore(db, now);
  const channels = new ChannelStore(db, keyring, now);
  requireMatchingKey(config.masterKeyFile, [
    ...connections.list().map((row) => () => credentials.get(row.id)),
    ...channels.list().map((row) => () => channels.secretConfig(row.id)),
  ]);
  const snapshots = new SnapshotStore(db, now);
  // Whatever process opened these runs is gone; an open run would block its connection's schedule.
  const interrupted = snapshots.interruptUnfinished();
  leases.clear();
  if (interrupted > 0) log("warn", `closed ${interrupted} unfinished sync run(s) as interrupted`);
  const unchecked = attempts.failUnfinishedChecks();
  if (unchecked > 0) log("warn", `failed ${unchecked} sign-in(s) left unchecked by a restart`);
  const order = new OrderStore(db, now);
  const wallet = new WalletStore(db, now);
  const settings = new SettingsStore(db, config.refreshIntervalSeconds, now);
  const noticeReads = new NoticeReadStore(db, now);
  const runner = new CliLoginRunner({ attemptsDir: join(config.dataDir, "attempts") });
  if (databasePath !== ":memory:") runner.sweep();
  const available =
    typeof options.connectors === "function"
      ? options.connectors(runner)
      : (options.connectors ?? []);
  const registry = createRegistry(available, config.enabledProviders);
  upgradeIdentities({ registry, connections, credentials, log });
  const actionStore = new ActionStore(db, now);
  const accountEvents = new AccountEventStore(db, now);
  const automation = new AutomationStore(db, now);
  const collection = new CollectionService({
    registry,
    connections,
    credentials,
    snapshots,
    leases,
    observer: new AccountEventService({ events: accountEvents, wallet, actions: actionStore }),
    now,
  });
  const deliveries = new DeliveryStore(db);
  const fetchFn: Fetch = options.fetch ?? ((input, init) => fetch(input, init));
  const actions = new ActionService({
    // The owner's setting is the only gate; it is read at call time.
    enabled: () => settings.get().accountActions,
    registry,
    connections,
    credentials,
    snapshots,
    actions: actionStore,
    leases,
    collection,
  });
  const autoReset = new AutoResetService({
    automation,
    connections,
    snapshots,
    actionRows: actionStore,
    events: accountEvents,
    actions,
  });
  const telemetry = new TelemetryService({
    version,
    fetch: fetchFn,
    now,
    enabled: () => config.telemetry && settings.get().usageStats,
    installId:
      options.telemetryState?.installId ?? memo(() => loadOrCreateInstallId(config.dataDir)),
    watermark: options.telemetryState?.watermark ?? fileWatermark(config.dataDir),
    facts: (since) => ({
      platform: process.platform,
      arch: process.arch,
      install: detectInstall(process.execPath, existsSync("/.dockerenv")),
      accounts: accountsPerProvider(connections.list()),
      plans: plansPerProvider(connections.list()),
      enabledProviders: config.enabledProviders,
      latestVersion: releases.known(),
      ...activityFacts(sqlite, settings.get(), since),
    }),
    ...(options.telemetryKey === undefined ? {} : { key: options.telemetryKey }),
    log,
  });
  errors.count = (message) => telemetry.countError(message);
  const releases = new ReleaseNotice({ version, fetch: fetchFn, now });
  const context: Omit<AppContext, "dispatcher" | "exchangeRates"> = {
    config,
    db,
    sqlite,
    keyring,
    auth: createAuth({
      db,
      secret: authSecret,
      baseUrl: origin,
      trustedOrigins,
      log,
      ...(options.rateLimit === undefined ? {} : { rateLimit: options.rateLimit }),
    }),
    credentials,
    leases,
    attempts,
    connections,
    snapshots,
    settings,
    refreshCalibration: new RefreshCalibration({
      snapshots,
      floorMs: () => settings.get().refreshIntervalMinutes * 60_000,
      now,
    }),
    noticeReads,
    pairings: new PairingService(now),
    order,
    wallet,
    accountEvents,
    automation,
    registry,
    runner,
    connect: new ConnectService({
      registry,
      attempts,
      connections,
      credentials,
      snapshots,
      leases,
      now,
    }),
    collection,
    actions,
    autoReset,
    channels,
    deliveries,
    telemetry,
    releases,
    fetch: fetchFn,
    trustedOrigins,
    now,
    log,
  };
  const dispatcher = new NotificationDispatcher({
    channels,
    deliveries,
    overview: (at) => overviewConnections(context, at),
    settings: () => settings.get(),
    derive:
      options.derive ??
      ((rows, current, at, topUps) =>
        deriveNotifications(rows, current, at, expiringTopUps(topUps))),
    topUps: () => wallet.book().topUps,
    dashboardUrl: config.publicUrl ? origin : null,
    fetch: fetchFn,
    log,
  });
  const exchangeRates = new ExchangeRateService({ fetch: fetchFn, now, log });
  return { ...context, dispatcher, exchangeRates };
}

/** Linked accounts per provider, for the daily usage ping. */
function accountsPerProvider(
  rows: readonly { readonly provider: string }[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row.provider] = (counts[row.provider] ?? 0) + 1;
  return counts;
}

/** Plan words a provider label may carry. Anything else, such as a workspace name, is dropped. */
const planWords = new Set([
  "free",
  "go",
  "plus",
  "pro",
  "max",
  "team",
  "teams",
  "business",
  "enterprise",
  "edu",
  "starter",
  "standard",
  "ultra",
  "premium",
  "supergrok",
  "heavy",
  "individual",
  "hobby",
]);

/** A label's plan reduced to known tier words and multipliers, such as `max_20x`, or `other`. */
export function planTier(provider: Provider, label: string): string {
  const { plan } = splitLabel(provider, label);
  if (plan === null) return "none";
  const words = plan
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => planWords.has(word) || /^\d{1,3}x$/.test(word));
  return words.length === 0 ? "other" : words.join("_");
}

/** Linked accounts per provider and plan tier, for the daily usage stats. */
function plansPerProvider(
  rows: readonly { readonly provider: Provider; readonly label: string }[],
): { provider: string; plan: string; count: number }[] {
  const counts = new Map<string, { provider: string; plan: string; count: number }>();
  for (const row of rows) {
    const plan = planTier(row.provider, row.label);
    const key = `${row.provider}:${plan}`;
    const seen = counts.get(key);
    if (seen) seen.count += 1;
    else counts.set(key, { provider: row.provider, plan, count: 1 });
  }
  return [...counts.values()];
}

/** Run `make` on the first call only, so the install ID file is touched only when a ping is sent. */
function memo<T>(make: () => T): () => T {
  let value: { readonly v: T } | null = null;
  return () => (value ??= { v: make() }).v;
}

/** Whether the database holds anything sealed with the master key. */
function holdsEncryptedData(sqlite: Database): boolean {
  const queries = [
    "SELECT 1 FROM credentials LIMIT 1",
    "SELECT 1 FROM notification_channels LIMIT 1",
    "SELECT 1 FROM auth_attempts WHERE private_ciphertext IS NOT NULL LIMIT 1",
  ];
  return queries.some((query) => sqlite.query(query).get() !== null);
}

/**
 * Refuse to start when the key opens none of the sealed rows: the database belongs to another key,
 * and every account would look fine but could not be refreshed. One readable row proves the key;
 * a damaged row is then reported by its own account. Each opener returns null when nothing is stored.
 */
function requireMatchingKey(path: string, openers: readonly (() => unknown)[]): void {
  let unreadable = 0;
  for (const open of openers) {
    try {
      if (open() !== null) return;
    } catch {
      unreadable += 1;
    }
  }
  if (unreadable === 0) return;
  throw new Error(
    `the master key file ${path} does not open the data in the database: it was sealed with another key, or it is damaged. ` +
      "Restore the key file that belongs to this database or point HEADROOM_MASTER_KEY_FILE at it.",
  );
}

/**
 * Read a one-line secret file, or create it with mode 0600 and a warning to back it up.
 * An empty file counts as missing: Better Auth would sign sessions with its public default secret.
 * With `guard`, a missing file is an error when `inUse` says existing data depends on it:
 * a new key would make every stored credential unreadable.
 */
export function loadOrCreateSecretFile(
  path: string,
  generate: () => string,
  log: AppContext["log"],
  label: string,
  guard?: { readonly variable: string; readonly inUse: () => boolean },
): string {
  const exists = existsSync(path);
  const current = exists ? readFileSync(path, "utf8").trim() : "";
  if (current !== "") return current;
  if (guard?.inUse()) {
    throw new Error(
      `the ${label} file ${path} is missing or empty, but the database holds data sealed with it. ` +
        `Restore the file or point ${guard.variable} at it. Headroom will not create a new ${label}: ` +
        "every stored credential would become unreadable.",
    );
  }
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const value = generate();
  writeFileSync(path, `${value}\n`, { mode: 0o600, flag: exists ? "w" : "wx" });
  chmodSync(path, 0o600);
  const loss = guard ? "losing it loses every connection" : "losing it signs you out";
  log("warn", `created a new ${label} at ${path}; back it up, ${loss}`);
  return value;
}
