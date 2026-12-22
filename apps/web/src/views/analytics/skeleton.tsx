import type { ReactNode } from "react";

import { ChevronDownIcon } from "../../icons.tsx";
import { browserStorage, readAnalyticsView } from "../../lib/device-prefs.ts";
import { GlanceCard } from "../../ui/glance-card.tsx";
import { LoadingNote, Sk } from "../../ui/skeleton.tsx";
// The skeleton is the Suspense fallback while this view's code loads, so its styles ship with the first screen.
import "./analytics.css";
import "./common.css";
import "./dashboard.css";
import "./room-charts.css";
import { Head, SectionFace } from "./head.tsx";
import { LegacyFrame } from "./legacy/frame.tsx";
import { sections, storedSection, type Section } from "./sections.ts";
import "./skeleton.css";

const count = (length: number): number[] => Array.from({ length }, (_, index) => index);

/** The account filter's closed dropdown, with its real label. */
function Filter() {
  return (
    <div className="an-filter">
      <div className="field fld" data-size="sm" inert>
        <button type="button" className="fld-trigger" data-size="sm" tabIndex={-1}>
          <span className="fld-value">
            <span className="fld-main">All Accounts</span>
          </span>
          <span className="fld-chevron" aria-hidden="true">
            <ChevronDownIcon />
          </span>
        </button>
      </div>
    </div>
  );
}

/** The section cards with their real names and drawings; the answers wait for history. */
function Cards(props: { readonly open: Section }) {
  return (
    <div className="an-tabs">
      {sections.map((section) => (
        <div key={section.value} className="an-tab" data-open={section.value === props.open}>
          <SectionFace section={section} answer={<Sk kind="text" width={180} />} />
        </div>
      ))}
    </div>
  );
}

function Who(props: { readonly width: number }) {
  return (
    <span className="an-who">
      <Sk width={18} height={18} className="ans-round" />
      <Sk kind="text" width={props.width} />
    </span>
  );
}

const footer = <Sk kind="text" width={150} />;
const nameWidths = [84, 72, 96, 78, 88] as const;

/** Rows of a mark, a name, a bar and a figure. */
function Rows(props: { readonly rows: number; readonly height: number }) {
  return (
    <div className="ans-rows">
      {count(props.rows).map((row) => (
        <div key={row} style={{ minHeight: props.height }}>
          <Who width={nameWidths[row % nameWidths.length] ?? 80} />
          <Sk kind="bar" height={6} />
          <Sk kind="text" width={48} />
        </div>
      ))}
    </div>
  );
}

function Tiles(props: { readonly rows: number }) {
  return (
    <div className="ans-tiles">
      {count(props.rows).map((row) => (
        <div key={row}>
          <Sk width={36} height={36} className="ans-tile" />
          <Sk kind="text" width="60%" />
          <Sk kind="text" width={56} />
        </div>
      ))}
    </div>
  );
}

function DashboardFrame() {
  return (
    <div className="an-stack">
      <div className="w-side">
        <GlanceCard title="Today vs Usual" note="" footer={footer}>
          <Rows rows={5} height={28} />
        </GlanceCard>
        <GlanceCard title="Going to Waste" note="Next 7 days" footer={footer}>
          <Tiles rows={4} />
        </GlanceCard>
      </div>
      <GlanceCard title="Until Reset" note="If the pace holds">
        <Rows rows={8} height={26} />
      </GlanceCard>
      <h2 className="an-heading">Patterns</h2>
      <GlanceCard title="Locked Days" note="Last 30 days" footer={footer}>
        <Rows rows={4} height={20} />
      </GlanceCard>
      <div className="w-side">
        <GlanceCard title="Plan Changes" note="Last 90 days" footer={footer}>
          <Tiles rows={3} />
        </GlanceCard>
        <GlanceCard title="When You Work" note="Weekdays, last 30 days" footer={footer}>
          <Sk kind="block" height={178} />
        </GlanceCard>
      </div>
    </div>
  );
}

function RoomFrame() {
  const name: ReactNode = <Sk kind="text" width={64} />;
  return (
    <section className="w-glance-card">
      <div className="w-card">
        <header className="w-card-head">
          <span className="rm-name">
            <Sk width={18} height={18} className="ans-round" />
            {name}
          </span>
          <Sk kind="text" width={72} />
        </header>
        <div className="w-card-body rm-body">
          <div className="rm-top">
            <p className="rm-figures">
              <Sk kind="text" width={64} />
            </p>
            <p className="rm-verdict">
              <Sk kind="text" width={96} />
              <Sk kind="text" width={84} />
            </p>
          </div>
          <Sk kind="block" height={186} />
        </div>
        <div className="w-card-foot rm-accounts">
          <Sk kind="text" width="70%" />
          <Sk kind="text" width="60%" />
        </div>
      </div>
    </section>
  );
}

function ForecastFrame() {
  return (
    <div className="w-side rm-cards">
      {count(4).map((card) => (
        <RoomFrame key={card} />
      ))}
    </div>
  );
}

/** The section opened last, with the real titles in place. */
function SectionsFrame() {
  const open = storedSection();
  return (
    <>
      <Cards open={open} />
      {open === "dashboard" ? <DashboardFrame /> : <ForecastFrame />}
    </>
  );
}

/** The page while its code or its history loads, in the version this device showed last. */
export function AnalyticsSkeleton() {
  const storage = browserStorage();
  const legacy = storage !== null && readAnalyticsView(storage) === "legacy";
  return (
    <div className="an-page" aria-busy="true">
      <LoadingNote>Loading your usage history.</LoadingNote>
      <div aria-hidden="true">
        <Head status={<Sk kind="text" width={190} />}>
          <Filter />
        </Head>
        {legacy ? <LegacyFrame /> : <SectionsFrame />}
      </div>
    </div>
  );
}
