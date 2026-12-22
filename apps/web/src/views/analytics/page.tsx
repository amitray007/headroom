import { Suspense, useMemo, useState } from "react";

import { buildAnalytics } from "@headroom/view-model/analytics";
import { demoHistory } from "@headroom/view-model/history-demo";
import { monthlyUsd } from "@headroom/view-model/wallet";
import { demoWallet } from "@headroom/view-model/wallet-demo";

import { LoadFailed, NoAccounts } from "../../dashboard/states.tsx";
import { ClockIcon } from "../../icons.tsx";
import { useDevicePrefs } from "../../lib/device-prefs.ts";
import { useExchangeRates } from "../../lib/exchange-rates.ts";
import { lazyNamed } from "../../lib/lazy-named.ts";
import { useNow } from "../../lib/now.ts";
import { useSettings } from "../../lib/settings.tsx";
import { useWallet } from "../../lib/wallet-store.ts";
import { EmptyState } from "../../ui/empty-state.tsx";
import { ErrorNotice } from "../../ui/error-notice.tsx";
import type { ViewProps } from "../props.ts";
import { AccountFilter } from "./common.tsx";
import { plural } from "./format.ts";
import { Head } from "./head.tsx";
import { LegacyFrame } from "./legacy/frame.tsx";
import { SectionsView } from "./sections-view.tsx";
import { buildSeries, narrowSeries } from "./series.ts";
import { AnalyticsSkeleton } from "./skeleton.tsx";
import { useHistory } from "./use-history.ts";
import "./analytics.css";
import "./common.css";

// Only owners who picked Legacy in Settings download the earlier reports.
const LegacyReports = lazyNamed(() => import("./legacy/reports.tsx"), "LegacyReports");

/**
 * Analytics, in two sections shown one at a time. Dashboard: how today compares, what is about to expire, every
 * limit until its reset, and the patterns of the last weeks. Forecast: the room left per account over the coming
 * days. The header holds what both share, and each section's card states its answer, so both read without opening
 * one. Settings can bring back the earlier reports instead. A missing reading is a gap, not zero.
 */
export function AnalyticsPage(props: ViewProps) {
  const { connections, failed, stale, reload } = props.overview;
  const { loaded } = useSettings();
  const [retrying, setRetrying] = useState(false);
  const retry = (): void => {
    setRetrying(true);
    void reload().finally(() => setRetrying(false));
  };
  if (connections === null) {
    return failed ? (
      <LoadFailed stale={false} busy={retrying} onRetry={retry} />
    ) : (
      <AnalyticsSkeleton />
    );
  }
  if (!loaded) return <AnalyticsSkeleton />;
  if (connections.length === 0) {
    return (
      <div className="reveal">
        <NoAccounts />
      </div>
    );
  }
  return (
    <div className="reveal an-page">
      {stale ? <LoadFailed stale busy={retrying} onRetry={retry} /> : null}
      <AnalyticsBoard connections={connections} />
    </div>
  );
}

const rebuildEvery = 5 * 60_000;

// Each section redraws only when its series changes, not on every clock tick of the page.

type Connections = NonNullable<ViewProps["overview"]["connections"]>;

/** The header's status line: how much history there is and how many accounts it covers. */
function statusLine(coverageDays: number | null, accounts: number): string {
  const covered =
    coverageDays === null
      ? null
      : `${coverageDays < 1 ? "Less than a day" : plural(Math.floor(coverageDays), "day")} of history`;
  const counted = plural(accounts, "account");
  return covered === null ? counted : `${covered} · ${counted}`;
}

/** One quiet line when the server keeps less than the longest range. */
function historyNote(retentionDays: number): string | null {
  return retentionDays < 90 ? `History keeps ${retentionDays} days.` : null;
}

const clock = (at: number): string =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function AnalyticsBoard(props: { readonly connections: Connections }) {
  const { connections } = props;
  const prefs = useDevicePrefs();
  const { settings } = useSettings();
  const rates = useExchangeRates();
  // The Wallet's costs price each account; Demo Mode reads its own in-memory book.
  const wallet = useWallet(
    prefs.demo
      ? {
          key: `${prefs.demoSeed}:${prefs.demoAnchor}`,
          make: () => demoWallet(prefs.demoSeed, connections, prefs.demoAnchor),
        }
      : null,
  );
  const idsKey = connections
    .map((connection) => connection.id)
    .toSorted()
    .join(",");
  const [retrying, setRetrying] = useState(false);
  const { state, reload } = useHistory(
    prefs.demo
      ? {
          key: `${prefs.demoSeed}:${prefs.demoAnchor}`,
          make: () => demoHistory(prefs.demoSeed, connections, prefs.demoAnchor, 90),
        }
      : null,
    idsKey,
  );
  // The cards read history, not the live second: rebuild every five minutes, not on each 30 second tick.
  const now = Math.floor(useNow() / rebuildEvery) * rebuildEvery;
  const priced = useMemo(
    () =>
      connections.map((connection) => ({
        id: connection.id,
        ...monthlyUsd(wallet.book.costs[connection.id] ?? null, rates.perUsd, wallet.loadFailed),
      })),
    [connections, wallet.book.costs, wallet.loadFailed, rates.perUsd],
  );
  const costs = useMemo(() => new Map(priced.map((item) => [item.id, item.usd])), [priced]);
  const priceNotes = useMemo(() => new Map(priced.map((item) => [item.id, item.note])), [priced]);
  const history = state.kind === "ready" ? state.history : null;
  // Plans are judged on 90 days of history; the patterns read the last 30 of them.
  const analytics = useMemo(
    () =>
      history === null ? null : buildAnalytics(connections, history, now, 90, costs, priceNotes),
    [connections, history, now, costs, priceNotes],
  );
  const series = useMemo(
    () => (analytics === null ? null : buildSeries(analytics, now)),
    [analytics, now],
  );
  // One account filter for the whole page, in its header. Null is every account.
  const [focus, setFocus] = useState<string | null>(null);
  // A picked account that left the list (removed, or Demo Mode turned on) falls back to every account.
  const inView = series?.accounts.find((account) => account.id === focus) ?? null;
  const focused = useMemo(
    () => (series === null ? null : narrowSeries(series, inView?.id ?? null)),
    [series, inView],
  );
  if (state.kind === "failed") {
    return (
      <ErrorNotice
        busy={retrying}
        onRetry={() => {
          setRetrying(true);
          void reload().finally(() => setRetrying(false));
        }}
      >
        Headroom could not load your usage history. Check that it is running and try again.
      </ErrorNotice>
    );
  }
  if (analytics === null || series === null || focused === null || !wallet.loaded) {
    return <AnalyticsSkeleton />;
  }
  const note = [
    historyNote(analytics.history.retentionDays),
    state.kind === "ready" && state.refreshFailedAfter !== null
      ? `Showing history from ${clock(state.refreshFailedAfter)}. Refresh failed.`
      : null,
    wallet.loadFailed ? "Prices did not load, so costs and savings are unknown." : null,
  ]
    .filter((line): line is string => line !== null)
    .join(" ");
  const status = statusLine(analytics.history.coverageDays, analytics.accounts.length);
  if (analytics.history.empty || analytics.accounts.length === 0) {
    return (
      <>
        <Head status={status} />
        {analytics.history.empty ? (
          <EmptyState framed icon={<ClockIcon />} title="No History Yet">
            Headroom reads your limits every few minutes. The first charts show here within a day.
          </EmptyState>
        ) : (
          <EmptyState framed icon={<ClockIcon />} title="No Limits to Chart">
            Your accounts report money only. Connect one with a usage limit to see it here.
          </EmptyState>
        )}
      </>
    );
  }
  const body = { series, inView: focused, account: inView, connections };
  return (
    <>
      <Head status={status}>
        <AccountFilter accounts={series.accounts} value={inView?.id ?? null} onChange={setFocus} />
      </Head>
      {note === "" ? null : <p className="an-note">{note}</p>}
      {settings.analyticsView === "legacy" ? (
        <Suspense fallback={<LegacyFrame />}>
          <LegacyReports {...body} />
        </Suspense>
      ) : (
        <SectionsView {...body} />
      )}
    </>
  );
}
