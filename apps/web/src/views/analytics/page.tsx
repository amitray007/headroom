import { memo, useMemo, useState } from "react";

import { buildAnalytics } from "@headroom/view-model/analytics";
import { demoHistory } from "@headroom/view-model/history-demo";
import { monthlyUsd } from "@headroom/view-model/wallet";
import { demoWallet } from "@headroom/view-model/wallet-demo";

import { LoadFailed, NoAccounts } from "../../dashboard/states.tsx";
import { useDevicePrefs } from "../../lib/device-prefs.ts";
import { useExchangeRates } from "../../lib/exchange-rates.ts";
import { useNow } from "../../lib/now.ts";
import { useSettings } from "../../lib/settings.tsx";
import { useWallet } from "../../lib/wallet-store.ts";
import { ErrorNotice } from "../../ui/error-notice.tsx";
import { Tabs } from "../../ui/tabs.tsx";
import type { ViewProps } from "../props.ts";
import { AccountFilter } from "./common.tsx";
import { Dashboard } from "./dashboard.tsx";
import { forecastHeadline, forecastsOf } from "./forecast.ts";
import { Head, SectionFace } from "./head.tsx";
import { RoomCharts } from "./room-charts.tsx";
import { sectionKeys, sections, sectionStore, type Section } from "./sections.ts";
import { buildSeries, narrowSeries } from "./series.ts";
import { AnalyticsSkeleton } from "./skeleton.tsx";
import { useStoredView } from "./stored-view.ts";
import { todayHeadline, todayOf } from "./today.ts";
import { useHistory } from "./use-history.ts";
import "./analytics.css";
import "./common.css";

/**
 * Analytics, in two sections shown one at a time. Dashboard: how today compares, what is about to expire, every
 * limit until its reset, and the patterns of the last weeks. Forecast: the room left per provider over the coming
 * days. The header holds what both share, and each section's card states its answer, so both read without opening
 * one. A missing reading is a gap, not zero.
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
const DashboardSection = memo(Dashboard);
const ForecastSection = memo(RoomCharts);

type Connections = NonNullable<ViewProps["overview"]["connections"]>;

const wholeDays = (days: number): string => {
  const count = Math.floor(days);
  return `${count} ${count === 1 ? "day" : "days"}`;
};

/** The header's status line: how much history there is and how many accounts it covers. */
function statusLine(coverageDays: number | null, accounts: number): string {
  const covered =
    coverageDays === null
      ? null
      : `${coverageDays < 1 ? "Less than a day" : wholeDays(coverageDays)} of history`;
  const counted = `${accounts} ${accounts === 1 ? "account" : "accounts"}`;
  return covered === null ? counted : `${covered} · ${counted}`;
}

/** One quiet line when the server keeps less than the longest range. */
function historyNote(retentionDays: number): string | null {
  return retentionDays < 90 ? `History keeps ${retentionDays} days.` : null;
}

const clock = (at: number): string =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** The section cards: each names its section and time span and states the section's answer. */
function SectionCards(props: {
  readonly open: Section;
  readonly answers: Readonly<Record<Section, string>>;
  readonly onOpen: (section: Section) => void;
}) {
  return (
    <Tabs
      label="Sections"
      tabs={sections.map((section) => ({
        value: section.value,
        label: <SectionFace section={section} answer={props.answers[section.value]} />,
      }))}
      value={props.open}
      onChange={props.onOpen}
      panelId="an-section"
      className="an-tabs"
      tabClassName="an-tab"
    />
  );
}

function AnalyticsBoard(props: { readonly connections: Connections }) {
  const { connections } = props;
  const prefs = useDevicePrefs();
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
  // One account filter for both sections, in the page header. Null is every account.
  const [focus, setFocus] = useState<string | null>(null);
  const [open, setOpen] = useStoredView<Section>(sectionStore, sectionKeys, "dashboard");
  // A picked account that left the list (removed, or Demo Mode turned on) falls back to every account.
  const inView = series?.accounts.find((account) => account.id === focus) ?? null;
  const focused = useMemo(
    () => (series === null ? null : narrowSeries(series, inView?.id ?? null)),
    [series, inView],
  );
  // Worked out once per rebuild, not on each clock tick; the cards above and the sections below read the same ones.
  const view = useMemo(() => {
    if (focused === null) return null;
    const forecasts = forecastsOf(focused);
    const today = todayOf(focused);
    const answers = { dashboard: todayHeadline(today), forecast: forecastHeadline(forecasts) };
    return { forecasts, today, answers };
  }, [focused]);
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
  if (
    analytics === null ||
    series === null ||
    focused === null ||
    view === null ||
    !wallet.loaded
  ) {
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
        <section className="an2-card" aria-label="Analytics">
          <p className="an-empty">
            {analytics.history.empty
              ? "No history yet. Headroom reads your limits every few minutes; check back in a day."
              : "No limits to chart yet. Analytics charts usage limits. Your accounts report money only."}
          </p>
        </section>
      </>
    );
  }
  return (
    <>
      <Head status={status}>
        <AccountFilter accounts={series.accounts} value={inView?.id ?? null} onChange={setFocus} />
      </Head>
      {note === "" ? null : <p className="an-note">{note}</p>}
      <SectionCards open={open} answers={view.answers} onOpen={setOpen} />
      {/* Hidden, not unmounted: switching back and forth keeps the section as it was. */}
      <div
        id="an-section"
        role="tabpanel"
        aria-label={sections.find((entry) => entry.value === open)?.label}
      >
        <div hidden={open !== "dashboard"}>
          <DashboardSection
            series={series}
            inView={focused}
            forecasts={view.forecasts}
            today={view.today}
            connections={connections}
          />
        </div>
        <div hidden={open !== "forecast"}>
          <ForecastSection series={focused} />
        </div>
      </div>
    </>
  );
}
