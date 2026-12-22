/* oxlint-disable jsx-a11y/prefer-tag-over-role -- an SVG chart needs role="img" with a label; <img> cannot hold the SVG marks and their hover regions */
import { useId, useRef, type PointerEvent } from "react";

import { shortDate } from "@headroom/view-model/time";

import { BrandMark } from "../../icons.tsx";
import { cssVars } from "../../ui/css-vars.ts";
import { cx } from "../../ui/cx.ts";
import { useSize, useTipLayer } from "./common.tsx";
import { forecastOf, isReadable, runOutText } from "./forecast.ts";
import { midnightOf, plural, stampOf } from "./format.ts";
import {
  drySpans,
  horizonOf,
  roomOf,
  sizeNote,
  type Point,
  type ProviderRoom,
  type RoomLine,
} from "./room.ts";
import { nextDays } from "./sections.ts";
import type { AccountSeries, Series } from "./series.ts";
import "./room-charts.css";

/** The Forecast section: one chart of room left per provider, all in view at once. */

/** Claude and Codex keep one colour each; a provider alone on its chart needs no colour to tell it apart. */
const providerColors: Partial<Record<ProviderRoom["provider"], string>> = {
  claude: "var(--series-3)",
  codex: "var(--series-1)",
};
const lineColors = ["var(--series-1)", "var(--series-3)", "var(--series-4)", "var(--series-2)"];

function colorOf(room: ProviderRoom, index: number): string {
  if (room.lines.length === 1) return providerColors[room.provider] ?? "var(--accent)";
  return lineColors[index] ?? "var(--series-5)";
}

const plotTop = 22;
const plotFoot = 24;
const gutter = 44;
/** The shortest plot; it grows when its card is stretched to a taller neighbour. */
const minPlot = 140;

interface Scale {
  readonly x: (at: number) => number;
  readonly y: (left: number) => number;
}

/** A path through the known points; a missing reading breaks it. */
function tracePath(points: readonly Point[], { x, y }: Scale): string {
  let open = false;
  let path = "";
  for (const { at, left } of points) {
    if (left !== null) path += `${open ? "L" : "M"}${x(at).toFixed(1)},${y(left).toFixed(1)}`;
    open = left !== null;
  }
  return path;
}

function areaPath(points: readonly Point[], scale: Scale): string {
  const known = points.filter((point) => point.left !== null);
  const first = known[0];
  const last = known.at(-1);
  if (first === undefined || last === undefined || first === last) return "";
  const floor = scale.y(0);
  return `${tracePath(known, scale)}L${scale.x(last.at)},${floor}L${scale.x(first.at)},${floor}Z`;
}

function daysBetween(from: number, until: number): number[] {
  const days: number[] = [];
  for (let at = from; at < until; at = midnightOf(at, 1)) days.push(at);
  return days;
}

const tickDay = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const tickText = (at: number): string => `${tickDay.format(at)} ${new Date(at).getDate()}`;

/** Days between axis labels, so they never touch. */
function labelStep(width: number): number {
  if (width < 340) return 4;
  return width < 760 ? 2 : 1;
}

function readingText(line: RoomLine, at: number, now: number): string {
  if (at > now && line.next.length === 0) return "too early to forecast";
  const left = (at > now ? line.next : line.past).findLast((point) => point.at <= at)?.left ?? null;
  if (left === null) return "no reading";
  return `${at > now ? "~" : ""}${Math.round(left)}% left`;
}

function Line(props: {
  readonly line: RoomLine;
  readonly color: string;
  readonly now: number;
  readonly scale: Scale;
  /** Shade under the line; only a line alone on its chart. */
  readonly shaded: boolean;
}) {
  const { line, scale } = props;
  const fade = useId();
  return (
    <g style={{ color: props.color }}>
      {props.shaded ? (
        <>
          <defs>
            <linearGradient id={fade} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath(line.past, scale)} fill={`url(#${fade})`} />
          <path d={areaPath(line.next, scale)} fill={`url(#${fade})`} opacity="0.4" />
        </>
      ) : null}
      <path className="rm-line" d={tracePath(line.past, scale)} />
      <path className="rm-line" data-expected="" d={tracePath(line.next, scale)} />
      {drySpans(line.next).map((span) => (
        <line
          key={span.from}
          className="rm-dry"
          x1={scale.x(span.from)}
          x2={scale.x(span.to)}
          y1={scale.y(0)}
          y2={scale.y(0)}
        />
      ))}
      <circle className="rm-dot" cx={scale.x(props.now)} cy={scale.y(line.left)} r="5" />
    </g>
  );
}

function RoomChart(props: { readonly room: ProviderRoom; readonly now: number }) {
  const { room, now } = props;
  const { lines } = room;
  const box = useRef<HTMLDivElement>(null);
  const cross = useRef<SVGLineElement>(null);
  const size = useSize(box);
  const tip = useTipLayer();
  const width = Math.max(gutter + 1, size.width);
  const plot = Math.max(minPlot, size.height - plotTop - plotFoot);
  const floor = plotTop + plot;
  const from = lines[0]?.past[0]?.at ?? now;
  const until = horizonOf(now);
  const scale: Scale = {
    x: (at) => gutter + ((at - from) / (until - from)) * (width - gutter),
    y: (left) => plotTop + (1 - left / 100) * plot,
  };
  const step = labelStep(width);
  const leave = (): void => {
    cross.current?.setAttribute("opacity", "0");
    tip.hide();
  };
  const move = (event: PointerEvent<SVGSVGElement>): void => {
    const px = Math.min(width, event.clientX - event.currentTarget.getBoundingClientRect().left);
    const at = from + ((px - gutter) / (width - gutter)) * (until - from);
    if (at < from) return leave();
    cross.current?.setAttribute("transform", `translate(${px},0)`);
    cross.current?.setAttribute("opacity", "1");
    tip.show(
      event.clientX,
      event.clientY,
      lines.map((line) => (
        <span key={line.key} className="rm-tip">
          {lines.length === 1 ? null : `${line.label}: `}
          {readingText(line, at, now)}
        </span>
      )),
      `${tickDay.format(at)}, ${shortDate(at)}${at > now ? " · expected" : ""}`,
    );
  };
  const summary = lines.map((line) => `${line.label} ${Math.round(line.left)}% left`).join(", ");
  return (
    <div ref={box} className="rm-plot" style={{ minHeight: plotTop + minPlot + plotFoot }}>
      <svg
        width={width}
        height={floor + plotFoot}
        role="img"
        aria-label={`${summary}. The last days and the next ${nextDays}.`}
        onPointerMove={move}
        onPointerLeave={leave}
      >
        {[100, 50, 0].map((level) => (
          <g key={level}>
            <line
              className="rm-grid"
              x1={gutter}
              x2={width}
              y1={scale.y(level)}
              y2={scale.y(level)}
            />
            <text className="rm-axis" x={gutter - 10} y={scale.y(level) + 4} textAnchor="end">
              {level}%
            </text>
          </g>
        ))}
        {daysBetween(from, until)
          .filter((_, index) => index % step === 0)
          .map((at) => (
            <text key={at} className="rm-axis" x={scale.x(at)} y={floor + 18}>
              {tickText(at)}
            </text>
          ))}
        <line className="rm-now" x1={scale.x(now)} x2={scale.x(now)} y1={plotTop - 4} y2={floor} />
        <text className="rm-axis" data-now="" x={scale.x(now)} y={12} textAnchor="middle">
          Now
        </text>
        {lines.map((line, index) => (
          <Line
            key={line.key}
            line={line}
            color={colorOf(room, index)}
            now={now}
            scale={scale}
            shaded={lines.length === 1}
          />
        ))}
        <line ref={cross} className="rm-now" y1={plotTop} y2={floor} opacity="0" />
      </svg>
      {tip.node}
    </div>
  );
}

function verdictOf(lines: readonly RoomLine[], now: number): { text: string; out: boolean } {
  const times = lines.map((line) => line.runsOut).filter((at) => at !== null);
  const gone = times.filter((at) => at <= now).length;
  if (gone > 0)
    return {
      text: gone === lines.length ? "Nothing left" : `${gone} of ${lines.length} at the limit`,
      out: true,
    };
  if (times.length > 0) return { text: `Runs out ${stampOf(Math.min(...times), now)}`, out: true };
  if (lines.every((line) => line.next.length === 0))
    return { text: "Too early to forecast", out: false };
  return { text: `Lasts past ${shortDate(horizonOf(now))}`, out: false };
}

function Key(props: { readonly color: string }) {
  return <i className="rm-key" style={cssVars({ "--key": props.color })} aria-hidden="true" />;
}

function Figures(props: { readonly room: ProviderRoom; readonly now: number }) {
  const { room, now } = props;
  const only = room.lines.length === 1 ? room.lines[0] : undefined;
  const verdict = verdictOf(room.lines, now);
  const perDay = only?.perDay ?? null;
  return (
    <div className="rm-top">
      <p className="rm-figures">
        {room.lines.map((line, index) => (
          <span key={line.key}>
            {only === undefined ? <Key color={colorOf(room, index)} /> : null}
            {Math.round(line.left)}%
          </span>
        ))}
        <span className="rm-unit">left</span>
      </p>
      <p className="rm-verdict">
        <span className={cx(verdict.out && "an-out")}>{verdict.text}</span>
        <span className="muted">
          {perDay === null ? "If the pace holds" : `Using ${Math.round(perDay)}% a day`}
        </span>
      </p>
    </div>
  );
}

function AccountLine(props: {
  readonly account: AccountSeries;
  readonly color: string | null;
  readonly now: number;
}) {
  const { account, now } = props;
  const forecast = forecastOf(account, now);
  const out = runOutText(forecast, now);
  const status = isReadable(account, now) ? null : forecast.note;
  return (
    <li>
      <span>
        {props.color === null ? null : <Key color={props.color} />}
        <b>{account.label}</b> {Math.round(100 - Math.min(100, forecast.used))}% left
      </span>
      <span className={out === null ? "muted" : "an-out"}>
        {out ?? status ?? `Resets ${stampOf(forecast.end, now)}`}
      </span>
    </li>
  );
}

function ProviderCard(props: { readonly room: ProviderRoom; readonly now: number }) {
  const { room, now } = props;
  const headingId = useId();
  const colorFor = (account: AccountSeries): string | null => {
    const index = room.lines.findIndex((line) => line.key === account.id);
    return index < 0 ? null : colorOf(room, index);
  };
  const note = [plural(room.accounts.length, "account"), sizeNote(room)]
    .filter((part) => part !== null)
    .join(" · ");
  return (
    <section className="w-glance-card" aria-labelledby={headingId}>
      <div className="w-card">
        <header className="w-card-head">
          <h2 id={headingId} className="rm-name">
            <BrandMark provider={room.provider} />
            {room.name}
          </h2>
          <span className="muted">{note}</span>
        </header>
        <div className="w-card-body rm-body">
          {room.lines.length === 0 ? (
            <p className="an-none muted">No current reading.</p>
          ) : (
            <>
              <Figures room={room} now={now} />
              <RoomChart room={room} now={now} />
            </>
          )}
        </div>
        <ul className="w-card-foot rm-accounts">
          {room.accounts.map((account) => (
            <AccountLine key={account.id} account={account} color={colorFor(account)} now={now} />
          ))}
        </ul>
      </div>
    </section>
  );
}

export function RoomCharts(props: { readonly series: Series }) {
  return (
    <div className="w-side rm-cards">
      {roomOf(props.series).map((room) => (
        <ProviderCard key={room.provider} room={room} now={props.series.now} />
      ))}
    </div>
  );
}
