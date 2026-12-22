import type { ReactNode } from "react";

import type { OverviewConnection } from "@headroom/view-model/overview";
import { shortDate } from "@headroom/view-model/time";
import { toneOf } from "@headroom/view-model/tone";

import { BrandMark } from "../../icons.tsx";
import { useSettings } from "../../lib/settings.tsx";
import { Bar, type BarTone } from "../../ui/bar.tsx";
import { cssVars } from "../../ui/css-vars.ts";
import { cx } from "../../ui/cx.ts";
import { GlanceCard } from "../../ui/glance-card.tsx";
import { Pill, type PillTone } from "../../ui/pill.tsx";
import { SparkBars } from "../../ui/spark-bars.tsx";
import { AccountLabel } from "./common.tsx";
import { runOutText, type Forecast } from "./forecast.ts";
import { clockText, day, hourText, hoursText, plural, untilText } from "./format.ts";
import {
  bandHours,
  busiestHour,
  lockedDaysOf,
  patternDays,
  weekdayHoursOf,
  type LockedDay,
} from "./patterns.ts";
import { planChangesOf, type PlanChange } from "./plan-changes.ts";
import type { AccountSeries, Series } from "./series.ts";
import type { DayUse, Today } from "./today.ts";
import { wasteDays, wasteOf } from "./waste.ts";
import "./dashboard.css";

/**
 * The Dashboard section. Today first: how the day compares and what is about to expire. Then every limit until its
 * reset. Then the patterns of the last weeks, which change slowly. Each account is measured in points of its own
 * limit; percentages of different accounts are never added.
 */

function Empty(props: { readonly children: string }) {
  return <p className="an-none muted">{props.children}</p>;
}

/* ------------------------------------------------------------ today */

function dayPill({ uses, busier, quieter }: Today): { tone: PillTone; words: string } | null {
  if (uses.length === 0) return null;
  if (busier > 0 && quieter > 0) return { tone: "neutral", words: "Mixed" };
  if (busier > 0) return { tone: "warn", words: "Busier Than Usual" };
  if (quieter > 0) return { tone: "neutral", words: "Quieter Than Usual" };
  return { tone: "good", words: "As Usual" };
}

function DayRow(props: { readonly use: DayUse; readonly most: number }) {
  const { account, today, usual, mood } = props.use;
  const share = (value: number): number => (value / props.most) * 100;
  return (
    <li>
      <AccountLabel account={account} />
      <div className="an-usual" style={cssVars({ "--usual": `${share(usual)}%` })}>
        <Bar
          thin
          percent={share(today)}
          tone={mood === "busier" ? "warn" : "neutral"}
          valueNow={Math.round(today)}
          label={`${account.label}, percent of its limit used today`}
        />
      </div>
      <span className="num">
        {Math.round(today)}% <span className="muted">usually {Math.round(usual)}%</span>
      </span>
    </li>
  );
}

const daysShown = 5;

function TodayCard(props: { readonly today: Today; readonly now: number }) {
  const { today, now } = props;
  const pill = dayPill(today);
  const shown = today.uses.slice(0, daysShown);
  const rest = today.uses.length - shown.length;
  const most = Math.max(1, ...shown.flatMap((use) => [use.today, use.usual]));
  const footer = [
    `Share of each limit used by ${clockText(now)}, against your ${today.weekend ? "weekends" : "weekdays"}`,
    rest > 0 ? `${rest} more` : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");
  return (
    <GlanceCard
      title="Today vs Usual"
      note={pill === null ? "" : <Pill tone={pill.tone}>{pill.words}</Pill>}
      footer={shown.length === 0 ? undefined : footer}
    >
      {shown.length === 0 ? (
        <Empty>This needs a few days of readings to know what is usual.</Empty>
      ) : (
        <ul className="an-today">
          {shown.map((use) => (
            <DayRow key={use.account.id} use={use} most={most} />
          ))}
        </ul>
      )}
    </GlanceCard>
  );
}

const wasteShown = 4;

function WasteCard(props: {
  readonly series: Series;
  readonly forecasts: readonly Forecast[];
  readonly connections: readonly OverviewConnection[];
}) {
  const { now } = props.series;
  const items = wasteOf(props.series, props.forecasts, props.connections);
  const rest = items.length - wasteShown;
  return (
    <GlanceCard
      title="Going to Waste"
      note={`Next ${wasteDays} days`}
      footer={rest > 0 ? `If the pace holds · ${rest} more` : "If the pace holds"}
    >
      {items.length === 0 ? (
        <Empty>Nothing is set to expire unused.</Empty>
      ) : (
        <ul className="w-renewals">
          {items.slice(0, wasteShown).map((item) => (
            <li key={item.key} className={item.at - now < day ? "soon" : undefined}>
              <span className="w-day-tile">
                <b className="num">{new Date(item.at).getDate()}</b>
                <span>{shortDate(item.at).split(" ")[0]}</span>
              </span>
              <Entry account={item.account} name={item.account.label} caption={item.caption}>
                {item.value}
              </Entry>
            </li>
          ))}
        </ul>
      )}
    </GlanceCard>
  );
}

/** The account's mark, two lines of text and a figure: the cells of a dated list's row after its tile. */
function Entry(props: {
  readonly account: AccountSeries;
  readonly name: string;
  readonly caption: string;
  readonly children: ReactNode;
}) {
  return (
    <>
      <BrandMark provider={props.account.story.provider} />
      <span className="w-renewal-text">
        <span className="w-renewal-name">{props.name}</span>
        <span className="w-renewal-when">{props.caption}</span>
      </span>
      <span className="w-renewal-amount num">{props.children}</span>
    </>
  );
}

/* ------------------------------------------------------------ until reset */

function forecastTone(forecast: Forecast, lowThreshold: number): BarTone {
  if (forecast.runsOut !== null || forecast.used >= 100) return "bad";
  // Red is for a limit that runs out; one that only comes close is a warning.
  const tone = toneOf(forecast.projected ?? forecast.used, lowThreshold);
  return tone === "good" ? "good" : "warn";
}

function UntilReset(props: { readonly forecasts: readonly Forecast[]; readonly now: number }) {
  const { settings } = useSettings();
  return (
    <GlanceCard title="Until Reset" note="If the pace holds">
      <table className="an-table">
        <thead>
          <tr>
            <th scope="col">Account</th>
            <th scope="col" className="an-table-bar" aria-label="Used and expected">
              <span className="an-keys">
                <span>
                  <i />
                  Used
                </span>
                <span>
                  <i data-kind="expected" />
                  Expected
                </span>
              </span>
            </th>
            <th scope="col">Used</th>
            <th scope="col">At Reset</th>
            <th scope="col" className="an-table-resets">
              Resets
            </th>
          </tr>
        </thead>
        <tbody>
          {props.forecasts.map((forecast) => {
            const { account, used, projected, end, note } = forecast;
            const out = runOutText(forecast, props.now);
            return (
              <tr key={account.id}>
                <th scope="row">
                  <AccountLabel account={account} />
                </th>
                <td className="an-table-bar">
                  <Bar
                    thin
                    percent={used}
                    {...(projected === null ? {} : { expected: Math.max(used, projected) })}
                    tone={forecastTone(forecast, settings.lowThresholdPercent)}
                    label={`${account.label}, percent of its limit used`}
                  />
                </td>
                <td className="num an-table-used">{Math.round(used)}%</td>
                <td className={cx("num", out !== null && "an-out")}>
                  {out ?? note ?? `~${Math.round(projected ?? 0)}%`}
                </td>
                <td className="num muted an-table-resets">
                  {end > props.now ? untilText(end, props.now) : "Unknown"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </GlanceCard>
  );
}

/* ------------------------------------------------------------ patterns */

function dayTitle(cell: LockedDay): string {
  const words =
    cell.hours > 0 ? `locked ${hoursText(cell.hours)}` : cell.known ? "not locked" : "no reading";
  return `${shortDate(cell.at)}: ${words}`;
}

const lockedState = (cell: LockedDay): string =>
  cell.hours > 0 ? "locked" : cell.known ? "open" : "unknown";

function LockedDays(props: { readonly series: Series }) {
  const { accounts } = props.series;
  const rows = accounts
    .map((account) => {
      const days = lockedDaysOf(props.series, account);
      return { account, days, hours: days.reduce((sum, cell) => sum + cell.hours, 0) };
    })
    .filter((row) => row.hours > 0)
    .toSorted((a, b) => b.hours - a.hours);
  const never = accounts.length - rows.length;
  const first = rows[0]?.days[0];
  return (
    <GlanceCard
      title="Locked Days"
      note={`Last ${patternDays} days`}
      footer={
        rows.length === 0 || never === 0 ? undefined : `${plural(never, "account")} never locked`
      }
    >
      {first === undefined ? (
        <Empty>No account hit its limit.</Empty>
      ) : (
        <ul className="an-locked">
          {rows.map(({ account, days, hours }) => (
            <li key={account.id}>
              <AccountLabel account={account} />
              <span className="an-strip" aria-hidden="true">
                {days.map((cell) => (
                  <i key={cell.at} data-day={lockedState(cell)} title={dayTitle(cell)} />
                ))}
              </span>
              <span className="num">{hoursText(hours)}</span>
            </li>
          ))}
          <li className="an-locked-axis" aria-hidden="true">
            <span>
              <span>{shortDate(first.at)}</span>
              <span>Today</span>
            </span>
          </li>
        </ul>
      )}
    </GlanceCard>
  );
}

const changeGlyphs: Readonly<Record<PlanChange["kind"], string>> = {
  move: "→",
  upgrade: "↑",
  downsize: "↓",
  cancel: "×",
};

function changeValue(change: PlanChange): string {
  if (change.blocked > 0) return `${hoursText(change.blocked)} locked`;
  return change.saves === null ? "—" : `~$${Math.round(change.saves)} / month`;
}

function PlanChangesCard(props: { readonly series: Series; readonly inView: Series }) {
  const { changes, keep, thin } = planChangesOf(props.series, props.inView.accounts);
  const footer = [
    keep > 0 ? `${plural(keep, "plan")} to keep` : null,
    thin > 0 ? `${thin} without enough history` : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");
  return (
    <GlanceCard
      title="Plan Changes"
      note="Last 90 days"
      footer={footer === "" ? undefined : footer}
    >
      {changes.length === 0 ? (
        <Empty>No change is worth making.</Empty>
      ) : (
        <ul className="w-renewals">
          {changes.map((change) => (
            <li key={change.account.id}>
              <span className="w-day-tile" aria-hidden="true">
                <b>{changeGlyphs[change.kind]}</b>
              </span>
              <Entry account={change.account} name={change.title} caption={change.caption}>
                {changeValue(change)}
              </Entry>
            </li>
          ))}
        </ul>
      )}
    </GlanceCard>
  );
}

const workPlot = 132;

function WhenYouWork(props: { readonly series: Series }) {
  const hours = weekdayHoursOf(props.series);
  const busiest = busiestHour(hours);
  const one = props.series.accounts.length === 1;
  const unit = one ? "% of its limit" : " accounts active";
  return (
    <GlanceCard
      title="When You Work"
      note="Weekdays, last 30 days"
      footer={
        busiest === null
          ? undefined
          : `Busiest ${hourText(busiest)} to ${hourText(busiest + bandHours)}`
      }
    >
      {busiest === null ? (
        <Empty>No weekday readings yet.</Empty>
      ) : (
        <div className="an-hours">
          <SparkBars
            label={
              one
                ? "Average use in each hour of a weekday"
                : "Average accounts active in each hour of a weekday"
            }
            height={workPlot}
            bars={hours.map((value, index) => ({
              key: String(index),
              label: hourText(index),
              value: value ?? 0,
              display: value === null ? "No reading" : `${value.toFixed(1)}${unit}`,
              active: index >= busiest && index < busiest + bandHours,
            }))}
          />
        </div>
      )}
    </GlanceCard>
  );
}

export function Dashboard(props: {
  /** Every account; another account can take the work of one in view. */
  readonly series: Series;
  /** The accounts in view. */
  readonly inView: Series;
  readonly forecasts: readonly Forecast[];
  readonly today: Today;
  readonly connections: readonly OverviewConnection[];
}) {
  const { series, inView, forecasts } = props;
  return (
    <div className="an-stack">
      <div className="w-side">
        <TodayCard today={props.today} now={inView.now} />
        <WasteCard series={inView} forecasts={forecasts} connections={props.connections} />
      </div>
      <UntilReset forecasts={forecasts} now={inView.now} />
      <h2 className="an-heading">Patterns</h2>
      <LockedDays series={inView} />
      <div className="w-side">
        <PlanChangesCard series={series} inView={inView} />
        <WhenYouWork series={inView} />
      </div>
    </div>
  );
}
