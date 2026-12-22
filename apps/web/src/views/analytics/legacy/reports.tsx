import { memo, useMemo, type ReactNode } from "react";

import { Tabs } from "../../../ui/tabs.tsx";
import type { BodyProps } from "../sections-view.tsx";
import { useStoredView } from "../stored-view.ts";
import { fitLine, PlanFitCard } from "./fit.tsx";
import { nowLine, RightNowCard } from "./now.tsx";
import { reportKeys, reports, reportStore, type Report } from "./reports.ts";
import { RhythmCard, summary } from "./rhythm.tsx";
import { TabFace } from "./tabs.tsx";

/**
 * The Analytics page as it was before the two sections (D54), for owners who pick Legacy in Settings: three
 * reports, one at a time, each tab stating its report's answer. It reads the same series as the current page.
 */

// Each card redraws only when its series changes, not on every clock tick of the page.
const Rhythm = memo(RhythmCard);
const RightNow = memo(RightNowCard);
const PlanFit = memo(PlanFitCard);

type Answer = { readonly big: ReactNode; readonly cap: ReactNode };

export function LegacyReports({ series, inView, account }: BodyProps) {
  const [open, setOpen] = useStoredView<Report>(reportStore, reportKeys, "rhythm");
  const answers = useMemo(
    (): Readonly<Record<Report, Answer>> => ({
      rhythm: summary(series, account),
      now: nowLine(inView),
      fit: fitLine(inView),
    }),
    [series, inView, account],
  );
  return (
    <>
      <Tabs
        label="Reports"
        tabs={reports.map((entry) => ({
          value: entry.value,
          label: <TabFace {...entry} {...answers[entry.value]} />,
        }))}
        value={open}
        onChange={setOpen}
        panelId="an-report"
        className="anl-tabs"
        tabClassName="anl-tab"
      />
      {/* Hidden, not unmounted: a view, range or pick made in one report survives a visit to another. */}
      <div
        id="an-report"
        role="tabpanel"
        aria-label={reports.find((entry) => entry.value === open)?.label}
      >
        <div hidden={open !== "rhythm"}>
          <Rhythm series={series} focused={inView} account={account} />
        </div>
        <div hidden={open !== "now"}>
          <RightNow series={inView} />
        </div>
        <div hidden={open !== "fit"}>
          <PlanFit series={inView} />
        </div>
      </div>
    </>
  );
}
