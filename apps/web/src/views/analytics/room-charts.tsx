/* oxlint-disable jsx-a11y/prefer-tag-over-role -- an SVG chart needs role="img" with a label; <img> cannot hold the SVG marks and their hover regions */
import { useId, useRef, type PointerEvent } from "react";

import { shortDate } from "@headroom/view-model/time";

import { BrandMark } from "../../icons.tsx";
import { cx } from "../../ui/cx.ts";
import { useSize, useTipLayer } from "./common.tsx";
import { forecastOf, runOutText } from "./forecast.ts";
import { midnightOf, stampOf } from "./format.ts";
import { drySpans, expectedAt, horizonOf, roomsOf, type Point, type Room } from "./room.ts";
import { nextDays } from "./sections.ts";
import type { AccountSeries, Series } from "./series.ts";
import "./room-charts.css";

/** The Forecast section: one chart of room left per account, all in view at once. */

/** A colour per provider, so its accounts read as a pair. The providers with a black and white mark stay neutral. */
const providerColors: Partial<Record<AccountSeries["story"]["provider"], string>> = {
  claude: "var(--series-3)",
  codex: "var(--series-1)",
  antigravity: "var(--series-4)",
  copilot: "var(--series-2)",
};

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

function readingText({ past, next }: Room, at: number, now: number): string {
  if (at > now && next.length === 0) return "No forecast";
  const left =
    at > now ? expectedAt(next, at) : (past.findLast((point) => point.at <= at)?.left ?? null);
  if (left === null) return "No reading";
  return `${at > now ? "~" : ""}${Math.round(left)}% left`;
}

function Line(props: { readonly room: Room; readonly now: number; readonly scale: Scale }) {
  const { room, now, scale } = props;
  const fade = useId();
  return (
    <>
      <defs>
        <linearGradient id={fade} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath(room.past, scale)} fill={`url(#${fade})`} />
      <path d={areaPath(room.next, scale)} fill={`url(#${fade})`} opacity="0.4" />
      <path className="rm-line" d={tracePath(room.past, scale)} />
      <path className="rm-line" data-expected="" d={tracePath(room.next, scale)} />
      {drySpans(room.next).map((span) => (
        <line
          key={span.from}
          className="rm-dry"
          x1={scale.x(span.from)}
          x2={scale.x(span.to)}
          y1={scale.y(0)}
          y2={scale.y(0)}
        />
      ))}
      {room.left !== null && room.past.at(-1)?.at === now ? (
        <circle className="rm-dot" cx={scale.x(now)} cy={scale.y(room.left)} r="5" />
      ) : null}
    </>
  );
}

function RoomChart(props: { readonly room: Room; readonly now: number }) {
  const { room, now } = props;
  const box = useRef<HTMLDivElement>(null);
  const cross = useRef<SVGLineElement>(null);
  const size = useSize(box);
  const tip = useTipLayer();
  const width = Math.max(gutter + 1, size.width);
  const plot = Math.max(minPlot, size.height - plotTop - plotFoot);
  const floor = plotTop + plot;
  const from = room.past[0]?.at ?? now;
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
      readingText(room, at, now),
      `${tickDay.format(at)}, ${shortDate(at)}${at > now ? " · expected" : ""}`,
    );
  };
  return (
    <div ref={box} className="rm-plot" style={{ minHeight: plotTop + minPlot + plotFoot }}>
      <svg
        width={width}
        height={floor + plotFoot}
        role="img"
        aria-label={`${room.account.label}, ${room.left === null ? "no current reading" : `${Math.round(room.left)}% left`}. The last days and the next ${nextDays}.`}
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
        <Line room={room} now={now} scale={scale} />
        <line ref={cross} className="rm-now" y1={plotTop} y2={floor} opacity="0" />
      </svg>
      {tip.node}
    </div>
  );
}

const perDayText = (perDay: number): string =>
  perDay > 0 && perDay < 0.5 ? "under 1%" : `${Math.round(perDay)}%`;

function RoomCard(props: { readonly room: Room; readonly now: number }) {
  const { room, now } = props;
  const { account, perDay } = room;
  const headingId = useId();
  const forecast = forecastOf(account, now);
  const out = runOutText(forecast, now);
  const color = providerColors[account.story.provider] ?? "var(--accent)";
  return (
    <section className="w-glance-card" aria-labelledby={headingId}>
      <div className="w-card">
        <header className="w-card-head">
          <h2 id={headingId} className="rm-name">
            <BrandMark provider={account.story.provider} />
            {account.label}
          </h2>
          <span className="muted">
            {forecast.end > now ? `Resets ${stampOf(forecast.end, now)}` : "Reset passed"}
          </span>
        </header>
        <div className="w-card-body rm-body" style={{ color }}>
          <div className="rm-top">
            <p className="rm-figures">
              {room.left === null ? "—" : `${Math.round(room.left)}%`}
              <span className="rm-unit">left</span>
            </p>
            <p className="rm-verdict">
              <span className={cx(out !== null && "an-out")}>
                {out ?? forecast.note ?? "Lasts to its reset"}
              </span>
              {perDay === null ? null : (
                <span className="muted">Using {perDayText(perDay)} a day</span>
              )}
            </p>
          </div>
          <RoomChart room={room} now={now} />
        </div>
      </div>
    </section>
  );
}

export function RoomCharts(props: { readonly series: Series }) {
  return (
    <div className="w-side rm-cards">
      {roomsOf(props.series).map((room) => (
        <RoomCard key={room.account.id} room={room} now={props.series.now} />
      ))}
    </div>
  );
}
