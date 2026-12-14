"use client";

import { formatDate } from "@/lib/format";
import type { TrendPoint } from "./progress-records";

const dateShort = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Rome",
});
const dayTime = (date: string) => Date.parse(`${date}T12:00:00Z`);

/** A value over time: line, dated points and the table of the data. */
export function TrendPlot({
  points,
  format,
  label,
  latestLabel,
  columnLabel,
  single,
  extra,
}: {
  points: TrendPoint[];
  format: (value: number) => string;
  /** Accessible name of the chart. */
  label: string;
  latestLabel: string;
  columnLabel: string;
  /** Shown under a chart with a single point. */
  single: string;
  /** Line after the latest value (e.g. the change since the first point). */
  extra?: React.ReactNode;
}) {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;

  const loads = points.map((point) => point.value);
  const min = Math.min(...loads);
  const max = Math.max(...loads);
  const interval = Math.max(1, (max - min) / 3);
  const magnitude = 10 ** Math.floor(Math.log10(interval));
  const step =
    ([1, 2, 2.5, 5, 10].find((size) => size * magnitude >= interval) ?? 10) *
    magnitude;
  const floor = Math.max(
    0,
    (Math.floor(min / step) - Number(min === max)) * step,
  );
  const ceil = Math.max(floor + 3 * step, Math.ceil(max / step) * step);
  const ticks = Array.from(
    { length: Math.round((ceil - floor) / step) + 1 },
    (_, index) => ceil - index * step,
  );
  const start = dayTime(first.date);
  const duration = dayTime(last.date) - start;
  const spansYears = first.date.slice(0, 4) !== last.date.slice(0, 4);
  const positions = points.map((point) => ({
    ...point,
    x: duration ? 3 + 94 * ((dayTime(point.date) - start) / duration) : 50,
    y: 100 * ((ceil - point.value) / (ceil - floor)),
  }));
  const line = positions.map(({ x, y }) => `${x},${y}`).join(" ");

  return (
    <div className="space-y-4">
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
        {latestLabel}{" "}
        <strong className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {format(last.value)}
        </strong>
        {extra}
      </p>
      <figure aria-label={label} className="min-w-0">
        <div
          className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 py-2 text-xs text-muted-foreground tabular-nums sm:gap-x-3"
          aria-hidden
        >
          <div className="relative w-14 text-right">
            {ticks.map((tick, index) => (
              <span
                key={tick}
                className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
                style={{ top: `${(100 * index) / (ticks.length - 1)}%` }}
              >
                {format(tick)}
              </span>
            ))}
          </div>
          <div className="relative h-36 sm:h-44">
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="h-full w-full overflow-visible"
            >
              {ticks.map((tick, index) => {
                const y = (100 * index) / (ticks.length - 1);
                return (
                  <line
                    key={tick}
                    x1="0"
                    x2="100"
                    y1={y}
                    y2={y}
                    vectorEffect="non-scaling-stroke"
                    className="stroke-border"
                  />
                );
              })}
              {points.length > 1 && (
                <polyline
                  points={line}
                  fill="none"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  className="stroke-primary"
                />
              )}
            </svg>
            {positions.map(({ id, x, y }) => (
              <span
                key={id}
                className="absolute size-2 -translate-1/2 rounded-full bg-primary ring-2 ring-card"
                style={{ left: `${x}%`, top: `${y}%` }}
              />
            ))}
          </div>
          <div
            className={`col-start-2 mt-2.5 flex gap-2 ${duration ? "justify-between" : "justify-center"}`}
          >
            <time dateTime={first.date}>
              {spansYears ? formatDate(first.date) : dateShort.format(start)}
            </time>
            {duration > 0 && (
              <time dateTime={last.date} className="text-right">
                {spansYears
                  ? formatDate(last.date)
                  : dateShort.format(dayTime(last.date))}
              </time>
            )}
          </div>
        </div>
        {points.length === 1 && (
          <p className="text-sm text-muted-foreground">{single}</p>
        )}
      </figure>
      <details className="border-t pt-2">
        <summary className="w-fit cursor-pointer rounded-sm py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary">
          Dati del grafico
        </summary>
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 font-medium">
                Data
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                {columnLabel}
              </th>
            </tr>
          </thead>
          <tbody>
            {points.toReversed().map(({ id, date, value }) => (
              <tr key={id} className="border-t">
                <td className="py-2">
                  <time dateTime={date}>{formatDate(date)}</time>
                </td>
                <td className="py-2 text-right">{format(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
