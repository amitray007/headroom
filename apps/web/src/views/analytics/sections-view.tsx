import { memo, useMemo } from "react";

import type { OverviewConnection } from "@headroom/view-model/overview";

import { Tabs } from "../../ui/tabs.tsx";
import { Dashboard } from "./dashboard.tsx";
import { forecastHeadline, forecastsOf } from "./forecast.ts";
import { SectionFace } from "./head.tsx";
import { RoomCharts } from "./room-charts.tsx";
import { sectionKeys, sections, sectionStore, type Section } from "./sections.ts";
import type { AccountSeries, Series } from "./series.ts";
import { useStoredView } from "./stored-view.ts";
import { todayHeadline, todayOf } from "./today.ts";

/** What the page hands to the sections, and to the legacy reports that can stand in for them. */
export interface BodyProps {
  /** Every account. */
  readonly series: Series;
  /** The accounts the page's filter leaves in view. */
  readonly inView: Series;
  /** The one account picked in the filter, or null for every account. */
  readonly account: AccountSeries | null;
  readonly connections: readonly OverviewConnection[];
}

// The sections redraw only when their series changes, not on every clock tick of the page.
const DashboardSection = memo(Dashboard);
const ForecastSection = memo(RoomCharts);

/** Dashboard and Forecast, one at a time, under two cards that each state their section's answer. */
export function SectionsView({ series, inView, connections }: BodyProps) {
  const [open, setOpen] = useStoredView<Section>(sectionStore, sectionKeys, "dashboard");
  // Worked out once per rebuild, not on each clock tick; the cards above and the sections below read the same ones.
  const { forecasts, today, answers } = useMemo(() => {
    const ahead = forecastsOf(inView);
    const day = todayOf(inView);
    return {
      forecasts: ahead,
      today: day,
      answers: { dashboard: todayHeadline(day), forecast: forecastHeadline(ahead) },
    };
  }, [inView]);
  return (
    <>
      <Tabs
        label="Sections"
        tabs={sections.map((section) => ({
          value: section.value,
          label: <SectionFace section={section} answer={answers[section.value]} />,
        }))}
        value={open}
        onChange={setOpen}
        panelId="an-section"
        className="an-tabs"
        tabClassName="an-tab"
      />
      {/* Hidden, not unmounted: switching back and forth keeps the section as it was. */}
      <div
        id="an-section"
        role="tabpanel"
        aria-label={sections.find((entry) => entry.value === open)?.label}
      >
        <div hidden={open !== "dashboard"}>
          <DashboardSection
            series={series}
            inView={inView}
            forecasts={forecasts}
            today={today}
            connections={connections}
          />
        </div>
        <div hidden={open !== "forecast"}>
          <ForecastSection series={inView} />
        </div>
      </div>
    </>
  );
}
