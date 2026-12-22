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
import { clockText, day, hourText, hoursText, midnightOf, plural, untilText } from "./format.ts";
import {
  bandHours,
  busiestHour,
  closestCallsOf,
  daysLimited,
  lockedDaysOf,
  patternDays,
  weekdayHoursOf,
  type LockedDay,
} from "./patterns.ts";
import { planChangesOf, type PlanChange, type PlanChanges } from "./plan-changes.ts";
import { PlansArt } from "./section-art.tsx";
import type { AccountSeries, Series } from "./series.ts";
import { learningOf, minDays, type DayUse, type Learning, type Today } from "./today.ts";
import { nextResetsOf, wasteDays, wasteOf } from "./waste.ts";
import "./dashboard.css";

/**
 * The Dashboard section. Today first: how the day compares and what is about to expire. Then every limit until its
 * reset. Then the patterns of the last weeks, which change slowly. Each account is measured in points of its own
 * limit; percentages of different accounts are never added.
 */

function Empty(props: { readonly children: ReactNode }) {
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

/** While no account has a usual day: how many comparable days each has collected. */
function LearningRow({ account, days }: Learning) {
  return (
    <li>
      <AccountLabel account={account} />
      <div className="an-usual" data-learning="">
        <Bar
          thin
          percent={(days / minDays) * 100}
          tone="neutral"
          valueNow={Math.round((days / minDays) * 100)}
          label={`${account.label}, days collected of the ${minDays} needed`}
        />
      </div>
      <span className="num">
        {days < minDays ? (
          <>
            {days} <span className="muted">of {minDays} days</span>
          </>
        ) : (
          <span className="muted">No use read today</span>
        )}
      </span>
    </li>
  );
}

function LearningCard(props: { readonly series: Series; readonly weekend: boolean }) {
  const rows = learningOf(props.series);
  const kind = props.weekend ? "weekend days" : "weekdays";
  // An account with enough days waits only for today's first reading.
  const learning = rows.some((row) => row.days < minDays);
  const { accounts } = props.series;
  return (
    <GlanceCard
      title="Today vs Usual"
      note={learning ? "Learning your usual day" : ""}
      footer={
        learning ? `The comparison starts after ${minDays} full ${kind} of readings` : undefined
      }
    >
      {rows.length === 0 ? (
        <Empty>
          {accounts.every((account) => account.story.inactive)
            ? "Reconnect to compare today with a usual day."
            : "No current reading to compare."}
        </Empty>
      ) : (
        <ul className="an-today">
          {rows.slice(0, daysShown).map((row) => (
            <LearningRow key={row.account.id} {...row} />
          ))}
        </ul>
      )}
    </GlanceCard>
  );
}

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
      footer={footer}
    >
      <ul className="an-today">
        {shown.map((use) => (
          <DayRow key={use.account.id} use={use} most={most} />
        ))}
      </ul>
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
  const waste = wasteOf(props.series, props.forecasts, props.connections);
  const resets = waste.length === 0 ? nextResetsOf(props.forecasts, now) : [];
  // Nothing to use up, and forecasts that say so; without any forecast the card claims nothing.
  const none = resets.length > 0;
  const items = none ? resets : waste;
  const rest = waste.length - wasteShown;
  return (
    <GlanceCard
      title="Going to Waste"
      note={none ? "Next resets" : `Next ${wasteDays} days`}
      footer={
        none
          ? props.forecasts.every((forecast) => forecast.note === null)
            ? `Nothing much goes to waste in the next ${wasteDays} days`
            : "If the pace holds"
          : waste.length === 0
            ? undefined
            : rest > 0
              ? `If the pace holds · ${rest} more`
              : "If the pace holds"
      }
    >
      {items.length === 0 ? (
        <Empty>
          {props.forecasts.every((forecast) => forecast.account.story.inactive)
            ? "Reconnect to see what would go to waste."
            : "Too early to tell what will be left at the next reset."}
        </Empty>
      ) : (
        <ul className="w-renewals">
          {items.slice(0, wasteShown).map((item) => (
            <li key={item.key} className={item.at - now < day ? "soon" : undefined}>
              <span className="w-day-tile">
                <b className="num">{new Date(item.at).getDate()}</b>
                <span>{shortDate(item.at).split(" ")[0]}</span>
              </span>
              <Entry account={item.account} name={item.account.label} caption={item.caption}>
                {none ? <span className="muted">{item.value}</span> : item.value}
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

/** One account's 30 days as squares, with a figure at the end. */
function DayStrip(props: {
  readonly account: AccountSeries;
  readonly days: readonly LockedDay[];
  /** The day the account came nearest to its limit, and its reading then. */
  readonly peak?: { readonly at: number; readonly used: number };
  readonly children: ReactNode;
}) {
  const { peak } = props;
  return (
    <li>
      <AccountLabel account={props.account} />
      <span className="an-strip" aria-hidden="true">
        {props.days.map((cell) =>
          cell.at === peak?.at ? (
            <i
              key={cell.at}
              data-day="peak"
              title={`${shortDate(cell.at)}: highest, ${Math.round(peak.used)}%`}
            />
          ) : (
            <i key={cell.at} data-day={lockedState(cell)} title={dayTitle(cell)} />
          ),
        )}
      </span>
      <span className="num">
        {props.children}
        {peak === undefined ? null : <span className="sr"> on {shortDate(peak.at)}</span>}
      </span>
    </li>
  );
}

function StripAxis(props: { readonly from: number }) {
  return (
    <li className="an-locked-axis" aria-hidden="true">
      <span>
        <span>{shortDate(props.from)}</span>
        <span>Today</span>
      </span>
    </li>
  );
}

const callsShown = 4;

function LockedDays(props: { readonly series: Series }) {
  const { now } = props.series;
  const accounts = daysLimited(props.series.accounts);
  const rows = accounts
    .map((account) => {
      const days = lockedDaysOf(props.series, account);
      return { account, days, hours: days.reduce((sum, cell) => sum + cell.hours, 0) };
    })
    .filter((row) => row.hours > 0)
    .toSorted((a, b) => b.hours - a.hours);
  const from = midnightOf(now, 1 - patternDays);
  if (rows.length === 0) return <ClosestCalls series={props.series} from={from} />;
  const never = accounts.length - rows.length;
  return (
    <GlanceCard
      title="Locked Days"
      note={`Last ${patternDays} days`}
      footer={never === 0 ? undefined : `${plural(never, "account")} never locked`}
    >
      <ul className="an-locked">
        {rows.map(({ account, days, hours }) => (
          <DayStrip key={account.id} account={account} days={days}>
            {hoursText(hours)}
          </DayStrip>
        ))}
        <StripAxis from={from} />
      </ul>
    </GlanceCard>
  );
}

/** With no locked day, the card shows how near each account came. */
function ClosestCalls(props: { readonly series: Series; readonly from: number }) {
  const calls = closestCallsOf(props.series);
  const lasting = daysLimited(props.series.accounts).length;
  const shortLimits = lasting < props.series.accounts.length;
  return (
    <GlanceCard
      title="Locked Days"
      note={`Last ${patternDays} days`}
      footer={
        calls.length === 0
          ? undefined
          : `${shortLimits ? "No weekly or monthly limit was hit." : props.series.accounts.length === 1 ? "It never hit its limit." : "No account hit its limit."} The marked day came closest.`
      }
    >
      {calls.length === 0 ? (
        <Empty>
          {lasting === 0
            ? "Limits of a few hours are not tracked day by day."
            : `No readings in the last ${patternDays} days.`}
        </Empty>
      ) : (
        <ul className="an-locked">
          {calls.slice(0, callsShown).map(({ account, days, peak, peakDay }) => (
            <DayStrip
              key={account.id}
              account={account}
              days={days}
              peak={{ at: peakDay, used: peak }}
            >
              {Math.round(peak)}% <span className="muted">highest</span>
            </DayStrip>
          ))}
          <StripAxis from={props.from} />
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

/** Rows the card fills: the changes first, then plans that fit. */
const plansShown = 4;

function PlanRow(props: {
  readonly glyph: string;
  readonly account: AccountSeries;
  readonly name: string;
  readonly caption: string;
  readonly children: ReactNode;
}) {
  return (
    <li>
      <span className="w-day-tile" aria-hidden="true">
        <b>{props.glyph}</b>
      </span>
      <Entry account={props.account} name={props.name} caption={props.caption}>
        {props.children}
      </Entry>
    </li>
  );
}

/** Why the card has no change to suggest, in a title and one line. */
function noChangeWords({ keep, open }: PlanChanges): { title: string; line: string } {
  const count = (reason: string): number => open.filter((plan) => plan.reason === reason).length;
  const young = count("new");
  const unpriced = count("price");
  if (keep.length > 0)
    return {
      title: "Your Plans Fit",
      line: [
        `${plural(keep.length, "plan")} to keep`,
        young > 0 ? `${young} too new to judge` : null,
        unpriced > 0 ? `${unpriced} without a cost` : null,
      ]
        .filter((part) => part !== null)
        .join(" · "),
    };
  if (unpriced > 0)
    return {
      title: "Costs Missing",
      line: "Add what each plan costs in the Wallet to get advice.",
    };
  if (young > 0)
    return { title: "Too Early to Judge", line: "Advice starts after two full weeks or months." };
  return open.length > 0
    ? { title: "Nothing to Judge", line: "Plans with only a limit of a few hours get no advice." }
    : { title: "No Active Plan", line: "Reconnect an account to get advice for it." };
}

function PlanChangesCard(props: { readonly series: Series; readonly inView: Series }) {
  const plans = planChangesOf(props.series, props.inView.accounts);
  const { changes, keep } = plans;
  if (changes.length === 0) {
    const { title, line } = noChangeWords(plans);
    return (
      <GlanceCard title="Plan Changes" note="Last 90 days">
        <div className="an-blank">
          <PlansArt />
          <p>{title}</p>
          <p className="muted">{line}</p>
        </div>
      </GlanceCard>
    );
  }
  const kept = keep.slice(0, Math.max(0, plansShown - changes.length));
  const young = plans.open.filter((plan) => plan.reason === "new").length;
  const footer = [
    keep.length > 0 ? `${plural(keep.length, "plan")} to keep` : null,
    young > 0 ? `${young} too new to judge` : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");
  return (
    <GlanceCard
      title="Plan Changes"
      note="Last 90 days"
      footer={footer === "" ? undefined : footer}
    >
      <ul className="w-renewals">
        {changes.map((change) => (
          <PlanRow
            key={change.account.id}
            glyph={changeGlyphs[change.kind]}
            account={change.account}
            name={change.title}
            caption={change.caption}
          >
            {changeValue(change)}
          </PlanRow>
        ))}
        {kept.map(({ account, average, highest }) => (
          <PlanRow
            key={account.id}
            glyph="✓"
            account={account}
            name={`Keep ${account.label}`}
            caption={`Highest ${Math.round(highest)}% of the limit`}
          >
            <span className="muted">{Math.round(average)}% on average</span>
          </PlanRow>
        ))}
      </ul>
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
          ? hours.every((value) => value === null)
            ? "No weekday readings yet. The busiest hours show here after a working day."
            : "No use on weekdays."
          : `Busiest ${hourText(busiest)} to ${hourText(busiest + bandHours)}`
      }
    >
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
            active: busiest !== null && index >= busiest && index < busiest + bandHours,
          }))}
        />
      </div>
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
        {props.today.uses.length === 0 ? (
          <LearningCard series={inView} weekend={props.today.weekend} />
        ) : (
          <TodayCard today={props.today} now={inView.now} />
        )}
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
