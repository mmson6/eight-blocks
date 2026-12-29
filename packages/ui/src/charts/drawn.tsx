"use client";

import type { ReactNode } from "react";
import { color as token } from "../tokens";
import { BASE, GRID, KEEP, REST } from "./colors";
import { useWidth } from "./frame";
import { nice, niceBothWays, tip } from "./scale";
import { type Unit, writeUnit } from "./units";

// Charts that are drawn: they measure their place first. Each says in its label what it shows; the numbers stand in the
// table of its box.

const BELOW = 26;
const INK = token.ink;
const n1 = (v: number): string => v.toFixed(1);

function Words({
  x,
  y,
  children,
  end,
  middle,
  strong,
  halo,
  size,
}: {
  readonly x: number;
  readonly y: number;
  readonly children: ReactNode;
  readonly end?: boolean | undefined;
  readonly middle?: boolean | undefined;
  readonly strong?: boolean | undefined;
  readonly halo?: boolean | undefined;
  readonly size?: number;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={end ? "end" : middle ? "middle" : "start"}
      className={`chart__words${strong ? " chart__words--strong" : ""}${halo ? " chart__words--halo" : ""}`}
      style={size ? { fontSize: size } : undefined}
    >
      {children}
    </text>
  );
}

function Frame({
  height,
  label,
  first,
  children,
}: {
  readonly height: number;
  readonly label: string;
  readonly first: number;
  readonly children: (width: number) => ReactNode;
}) {
  const { ref, width } = useWidth(first);
  return (
    <div ref={ref} className="chart" style={{ height }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {children(width)}
      </svg>
    </div>
  );
}

const Axis = ({
  width,
  left,
  ticks,
  y,
  unit,
}: {
  readonly width: number;
  readonly left: number;
  readonly ticks: readonly number[];
  readonly y: (v: number) => number;
  readonly unit: Unit;
}) => (
  <>
    {ticks.map((t) => (
      <g key={t}>
        <line x1={left} x2={width} y1={y(t)} y2={y(t)} stroke={t === 0 ? BASE : GRID} strokeWidth={1} />
        <Words x={left - 10} y={y(t) + 4.5} end>
          {writeUnit(unit, t)}
        </Words>
      </g>
    ))}
  </>
);

/** Which words under a chart have room. The last one stays, `keep` stays too, and what would touch the next is left out. */
export function withRoom(
  words: readonly (string | undefined)[],
  centers: readonly number[],
  keep = -1,
): boolean[] {
  const room = words.map(() => false);
  const half = (i: number) => ((words[i]?.length ?? 0) * 6.8) / 2;
  const least = keep >= 0 && words[keep] ? (centers[keep] ?? 0) + half(keep) + 8 : Number.NEGATIVE_INFINITY;
  let limit = Number.POSITIVE_INFINITY;
  for (let i = words.length - 1; i >= 0; i--) {
    if (!words[i]) continue;
    const at = centers[i] ?? 0;
    if (i !== keep && (at + half(i) > limit || at - half(i) < least)) continue;
    room[i] = true;
    limit = at - half(i) - 8;
  }
  return room;
}

const up = (x: number, y: number, w: number, h: number): string => {
  const r = Math.min(4, h, w / 2);
  return `M${n1(x)} ${n1(y + h)}V${n1(y + r)}q0 ${-r} ${r} ${-r}h${n1(w - 2 * r)}q${r} 0 ${r} ${r}V${n1(y + h)}z`;
};
const down = (x: number, y: number, w: number, h: number): string => {
  const r = Math.min(4, h, w / 2);
  return `M${n1(x)} ${n1(y)}V${n1(y + h - r)}q0 ${r} ${r} ${r}h${n1(w - 2 * r)}q${r} 0 ${r} ${-r}V${n1(y)}z`;
};

export interface ColumnDatum {
  readonly value: number;
  /** Under the column. Not every one needs a word. */
  readonly label?: string;
  /** What it is called when somebody points at it. */
  readonly name: string;
  readonly text: string;
  /** Written over it: only on the one the chart is about. */
  readonly over?: string;
  readonly strong?: boolean;
  readonly color?: string;
  /** The same day of the week before, as a light column on its left. */
  readonly beside?: number;
}
/** One number over time. */
export function Columns({
  data,
  label,
  height = 220,
  unit,
  goal,
  allStrong,
  left = 52,
  steps = 3,
  first = 496,
}: {
  readonly data: readonly ColumnDatum[];
  readonly label: string;
  readonly height?: number;
  readonly unit: Unit;
  readonly goal?: { readonly value: number; readonly label: string };
  readonly allStrong?: boolean;
  readonly left?: number;
  readonly steps?: number;
  readonly first?: number;
}) {
  const plot = height - BELOW;
  const top = 22;
  // Without any number yet the axis still has a top.
  const most = (Math.max(...data.flatMap((d) => [d.value, d.beside ?? 0]), goal?.value ?? 0, 0) || 10) * 1.04;
  const s = niceBothWays(Math.min(0, ...data.map((d) => d.value)), most, steps);
  const y = (v: number) => top + (plot - top) * (1 - (v - s.min) / (s.max - s.min));
  const two = data.some((d) => d.beside !== undefined);
  return (
    <Frame height={height} label={label} first={first}>
      {(w) => {
        const band = (w - left) / Math.max(1, data.length);
        const bar = two
          ? Math.min(18, Math.max(3, band * 0.34))
          : Math.min(24, Math.max(3, band - Math.max(2, band * 0.28)));
        const room = withRoom(
          data.map((d) => d.label),
          data.map((_, i) => left + band * (i + 0.5)),
        );
        return (
          <>
            <Axis width={w} left={left} ticks={s.ticks} y={y} unit={unit} />
            {data.map((d, i) => {
              const x = left + band * i + (band - bar) / 2 + (two ? bar / 2 + 1 : 0);
              const before = d.beside ? y(0) - y(d.beside) : 0;
              const from = y(Math.max(0, d.value));
              const tall = Math.abs(y(d.value) - y(0));
              return (
                <g key={d.name} {...tip(d.name, d.text)}>
                  <rect x={left + band * i} y={top} width={band} height={plot - top} fill="transparent" />
                  {before > 0.3 ? (
                    <path d={up(x - bar - 2, y(0) - before, bar, before)} fill={token.borderStrong} />
                  ) : null}
                  {tall > 0.3 ? (
                    <path
                      d={d.value >= 0 ? up(x, from, bar, tall) : down(x, y(0), bar, tall)}
                      fill={d.color ?? (d.strong || allStrong ? KEEP : REST)}
                    />
                  ) : null}
                  {d.over ? (
                    <Words
                      x={i === data.length - 1 ? Math.min(w, x + bar + 6) : x + bar / 2}
                      y={from - 8}
                      end={i === data.length - 1}
                      middle={i !== data.length - 1}
                      strong
                      halo
                      size={14}
                    >
                      {d.over}
                    </Words>
                  ) : null}
                  {d.label && room[i] ? (
                    <Words x={left + band * (i + 0.5)} y={height - 6} middle>
                      {d.label}
                    </Words>
                  ) : null}
                </g>
              );
            })}
            {goal ? (
              <>
                <line
                  x1={left}
                  x2={w}
                  y1={y(goal.value)}
                  y2={y(goal.value)}
                  stroke={token.inkMuted}
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                />
                <Words x={left + 4} y={y(goal.value) - 8} strong halo>
                  {goal.label}
                </Words>
              </>
            ) : null}
          </>
        );
      }}
    </Frame>
  );
}

export interface StackDatum {
  readonly parts: readonly number[];
  readonly label?: string;
  readonly labelFrom?: "start" | "middle";
  readonly name: string;
}
/** Several places over time, and what the same weeks were a year before. */
export function Stacked({
  data,
  keys,
  label,
  height = 280,
  unit,
  before,
  marks = [],
  left = 52,
  steps = 4,
  first = 1056,
}: {
  readonly data: readonly StackDatum[];
  readonly keys: readonly { readonly name: string; readonly color: string }[];
  readonly label: string;
  readonly height?: number;
  readonly unit: Unit;
  readonly before?: readonly number[] | null;
  readonly marks?: readonly { readonly at: number; readonly text: string }[];
  readonly left?: number;
  readonly steps?: number;
  readonly first?: number;
}) {
  const plot = height - BELOW;
  const top = marks.length > 0 ? 44 : 16;
  const sums = data.map((d) => d.parts.reduce((a, v) => a + v, 0));
  const s = nice(Math.max(...sums, ...(before ?? [0]), 0) * 1.03, steps);
  const y = (v: number) => top + (plot - top) * (1 - v / s.max);
  return (
    <Frame height={height} label={label} first={first}>
      {(w) => {
        const band = (w - left) / Math.max(1, data.length);
        const bar = Math.min(24, Math.max(3, band - Math.max(2, band * 0.26)));
        const line = before
          ?.map((v, i) => `${i ? "L" : "M"}${n1(left + band * (i + 0.5))} ${n1(y(v))}`)
          .join("");
        const ends = [-99, -99];
        const room = withRoom(
          data.map((d) => d.label),
          data.map(
            (d, i) => left + band * (i + 0.5) + (d.labelFrom === "start" ? (d.label?.length ?? 0) * 3.4 : 0),
          ),
        );
        return (
          <>
            <Axis width={w} left={left} ticks={s.ticks} y={y} unit={unit} />
            {data.map((d, i) => {
              const x = left + band * i + (band - bar) / 2;
              const last = d.parts.reduce((a, v, j) => (v > 0 ? j : a), 0);
              let sum = 0;
              return (
                <g
                  key={d.name}
                  {...tip(
                    d.name,
                    ...keys
                      .map((k, j) => `${k.name}: ${writeUnit(unit, d.parts[j] ?? 0)}: ${k.color}`)
                      .reverse(),
                    `All: ${writeUnit(unit, sums[i] ?? 0)}`,
                    before && `A year before: ${writeUnit(unit, before[i] ?? 0)}`,
                  )}
                >
                  <rect x={left + band * i} y={top} width={band} height={plot - top} fill="transparent" />
                  {d.parts.map((v, j) => {
                    if (v <= 0) return null;
                    const low = y(sum);
                    sum += v;
                    const high = y(sum);
                    const gap = j === last ? 0 : low - high > 4 ? 2 : 0.6;
                    const tall = low - high - gap;
                    if (tall <= 0.3) return null;
                    return (
                      <path
                        key={keys[j]?.name}
                        fill={keys[j]?.color}
                        d={
                          j === last
                            ? up(x, high, bar, tall)
                            : `M${n1(x)} ${n1(high + gap)}h${n1(bar)}v${n1(tall)}h${n1(-bar)}z`
                        }
                      />
                    );
                  })}
                  {d.label && room[i] ? (
                    <Words
                      x={x + (d.labelFrom === "start" ? 0 : bar / 2)}
                      y={height - 6}
                      middle={d.labelFrom !== "start"}
                    >
                      {d.label}
                    </Words>
                  ) : null}
                </g>
              );
            })}
            {line ? (
              <g style={{ pointerEvents: "none" }}>
                <path d={line} fill="none" stroke="#FFFFFF" strokeWidth={5} strokeLinejoin="round" />
                <path d={line} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
              </g>
            ) : null}
            {[...marks]
              .sort((a, b) => a.at - b.at)
              .map((k) => {
                const x = left + band * (k.at + 0.5);
                const atRight = x > w - 150;
                const long = k.text.length * 7.2 + 8;
                const from = atRight ? x - long : x;
                const row = from < (ends[0] ?? 0) + 6 ? 1 : 0;
                ends[row] = from + long;
                return (
                  <g key={k.text}>
                    <line
                      x1={x}
                      x2={x}
                      y1={row ? 22 : 8}
                      y2={plot}
                      stroke={INK}
                      strokeWidth={1}
                      strokeDasharray="2 3"
                    />
                    <Words x={x + (atRight ? -5 : 5)} y={row ? 32 : 16} end={atRight} strong halo>
                      {k.text}
                    </Words>
                  </g>
                );
              })}
          </>
        );
      }}
    </Frame>
  );
}

export interface Series {
  readonly name: string;
  readonly color: string;
  readonly points: readonly (number | null)[];
  readonly width?: number;
}
/** Lines over time, with a range around them if one is known. */
export function TimeLines({
  series,
  label,
  height = 260,
  unit,
  names,
  words,
  range,
  floor,
  now,
  nowWords,
  point,
  area,
  steps,
  stepLine,
  at,
  left = 52,
  pad = 8,
  first = 1056,
}: {
  readonly series: readonly Series[];
  readonly label: string;
  readonly height?: number;
  readonly unit: Unit;
  /** What each point is called. */
  readonly names: readonly string[];
  /** Under the axis, "" for none. */
  readonly words: readonly string[];
  readonly range?: {
    readonly low: readonly (number | null)[];
    readonly high: readonly (number | null)[];
  } | null;
  readonly floor?: { readonly value: number; readonly label: string; readonly end?: boolean };
  /** Index of today. */
  readonly now?: number;
  readonly nowWords?: readonly [before: string, after: string];
  readonly point?: { readonly at: number; readonly value: number; readonly lines: readonly string[] };
  readonly area?: boolean;
  readonly steps?: number;
  /** Money stays as it is until the next day it moves. */
  readonly stepLine?: boolean;
  /** Places on the axis, when the points do not stand evenly. */
  readonly at?: readonly number[];
  readonly left?: number;
  readonly pad?: number;
  readonly first?: number;
}) {
  const plot = height - BELOW;
  // Two lines of words about a point need their own place above the highest line of the chart.
  const top = point ? 52 : 18;
  const all = [
    ...series.flatMap((s) => s.points),
    ...(range ? range.high : []),
    ...(range ? range.low : []),
    floor?.value ?? 0,
  ].filter((v): v is number => v !== null);
  const s = niceBothWays(Math.min(0, ...all), Math.max(...all, 0) * 1.05, steps ?? 4);
  const count = series[0]?.points.length ?? 0;
  const y = (v: number) => top + (plot - top) * (1 - (v - s.min) / (s.max - s.min));
  return (
    <Frame height={height} label={label} first={first}>
      {(w) => {
        const wide = w - left - 2 * pad;
        const x = (i: number): number => {
          if (count < 2) return left + pad;
          if (!at) return left + pad + (wide * i) / (count - 1);
          const [a = 0, z = 1] = [at[0], at[count - 1]];
          return left + pad + (wide * ((at[i] ?? 0) - a)) / (z - a || 1);
        };
        const path = (points: readonly (number | null)[]): string => {
          let text = "";
          let pen = false;
          points.forEach((v, i) => {
            if (v === null) {
              pen = false;
              return;
            }
            if (stepLine && pen) text += `H${n1(x(i))}V${n1(y(v))}`;
            else text += `${pen ? "L" : "M"}${n1(x(i))} ${n1(y(v))}`;
            pen = true;
          });
          return text;
        };
        const known = range ? range.low.flatMap((v, i) => (v === null ? [] : [i])) : [];
        const band = range
          ? `M${known.map((i) => `${n1(x(i))} ${n1(y(range.high[i] ?? 0))}`).join("L")}L${[...known]
              .reverse()
              .map((i) => `${n1(x(i))} ${n1(y(range.low[i] ?? 0))}`)
              .join("L")}z`
          : "";
        const room = withRoom(
          words,
          words.map((word, i) => x(i) + (i === 0 ? 3.4 : i === count - 1 ? -3.4 : 0) * word.length),
          0,
        );
        return (
          <>
            <Axis width={w} left={left} ticks={s.ticks} y={y} unit={unit} />
            {now === undefined ? null : (
              <>
                <line x1={x(now)} x2={x(now)} y1={top - 6} y2={plot} stroke={BASE} strokeWidth={1} />
                {nowWords ? (
                  <>
                    <Words x={x(now) - 8} y={top + 4} end>
                      {nowWords[0]}
                    </Words>
                    <Words x={x(now) + 8} y={top + 4} strong>
                      {nowWords[1]}
                    </Words>
                  </>
                ) : null}
              </>
            )}
            {known.length > 1 ? <path d={band} fill={KEEP} opacity={0.13} /> : null}
            {area && series[0] ? (
              <path
                d={`${path(series[0].points)}V${n1(y(s.min))}H${n1(x(0))}z`}
                fill={series[0].color}
                opacity={0.1}
              />
            ) : null}
            {series.map((l) => {
              const end = l.points.reduce<number>((a, v, i) => (v === null ? a : i), 0);
              return (
                <g key={l.name}>
                  <path
                    d={path(l.points)}
                    fill="none"
                    stroke={l.color}
                    strokeWidth={l.width ?? 2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  <circle cx={x(end)} cy={y(l.points[end] ?? 0)} r={6} fill="#FFFFFF" />
                  <circle cx={x(end)} cy={y(l.points[end] ?? 0)} r={4} fill={l.color} />
                </g>
              );
            })}
            {floor ? (
              <>
                <line
                  x1={left}
                  x2={w}
                  y1={y(floor.value)}
                  y2={y(floor.value)}
                  stroke={token.inkMuted}
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                />
                <Words
                  x={floor.end ? w : left + 4}
                  y={y(floor.value) - 8}
                  end={floor.end ?? false}
                  strong
                  halo
                >
                  {floor.label}
                </Words>
              </>
            ) : null}
            {point ? (
              <>
                {/* The words stand at the top, where nothing else is, and a line leads down to the point. */}
                <line
                  x1={x(point.at)}
                  x2={x(point.at)}
                  y1={6}
                  y2={y(point.value) - 8}
                  stroke={INK}
                  strokeWidth={1.5}
                  strokeDasharray="1.5 4"
                  strokeLinecap="round"
                />
                <circle cx={x(point.at)} cy={y(point.value)} r={7} fill="#FFFFFF" />
                <circle cx={x(point.at)} cy={y(point.value)} r={5} fill={INK} />
                {point.lines.map((line, j) => (
                  <Words
                    key={line}
                    x={x(point.at) + (x(point.at) > w - 190 ? -9 : 9)}
                    y={18 + j * 19}
                    end={x(point.at) > w - 190}
                    strong={j === 0}
                    halo
                    size={14}
                  >
                    {line}
                  </Words>
                ))}
              </>
            ) : null}
            {words.map((word, i) =>
              word && room[i] ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: places on the axis
                <Words key={i} x={x(i)} y={height - 6} middle={i > 0 && i < count - 1} end={i === count - 1}>
                  {word}
                </Words>
              ) : null,
            )}
            {names.map((name, i) => {
              const from = i === 0 ? x(0) - pad : (x(i - 1) + x(i)) / 2;
              const to = i === count - 1 ? x(i) + pad : (x(i) + x(i + 1)) / 2;
              return (
                <g
                  // biome-ignore lint/suspicious/noArrayIndexKey: places on the axis
                  key={i}
                  className="chart__at"
                  {...tip(
                    name,
                    ...series.flatMap((l) => {
                      const v = l.points[i];
                      return v === null || v === undefined
                        ? []
                        : [`${l.name}: ${writeUnit(unit, v)}: ${l.color}`];
                    }),
                    range?.low[i] != null &&
                      `Range: ${writeUnit(unit, range.low[i] ?? 0)} to ${writeUnit(unit, range.high[i] ?? 0)}`,
                  )}
                >
                  <rect
                    x={from}
                    y={top}
                    width={Math.max(1, to - from)}
                    height={plot - top}
                    fill="transparent"
                  />
                  <line x1={x(i)} x2={x(i)} y1={top} y2={plot} stroke={INK} strokeWidth={1} />
                </g>
              );
            })}
          </>
        );
      }}
    </Frame>
  );
}

export interface Dot {
  readonly value: number;
  readonly name: string;
  readonly text: string;
  readonly more?: string;
  readonly bad?: boolean;
  readonly beside?: string;
  readonly label?: string;
}
/** One dot for each batch, and the band where they usually are. */
export function Dots({
  dots,
  low,
  high,
  middle,
  label,
  height = 220,
  unit,
  left = 52,
  first = 496,
}: {
  readonly dots: readonly Dot[];
  readonly low: number;
  readonly high: number;
  readonly middle: number;
  readonly label: string;
  readonly height?: number;
  readonly unit: Unit;
  readonly left?: number;
  readonly first?: number;
}) {
  const plot = height - BELOW;
  const values = dots.map((d) => d.value);
  const min = Math.floor(Math.min(low, ...values) - 1);
  const max = Math.ceil(Math.max(high, ...values) + 1);
  const step = max - min > 14 ? 4 : max - min > 7 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step);
  const y = (v: number) => 10 + (plot - 10) * (1 - (v - min) / (max - min));
  return (
    <Frame height={height} label={label} first={first}>
      {(w) => {
        const x = (i: number) =>
          left + 16 + (dots.length < 2 ? 0 : ((w - left - 32) * i) / (dots.length - 1));
        return (
          <>
            <Axis width={w} left={left} ticks={ticks} y={y} unit={unit} />
            <rect
              x={left}
              width={w - left}
              y={y(high)}
              height={Math.max(1, y(low) - y(high))}
              fill={KEEP}
              opacity={0.1}
            />
            <line x1={left} x2={w} y1={y(middle)} y2={y(middle)} stroke={KEEP} strokeWidth={1} />
            {dots.map((d, i) => {
              // Near the right edge the words stand before the dot, or they would leave the page.
              const late = i > 0 && i >= (dots.length - 1) * 0.6;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: batches in time
                <g key={i} {...tip(d.name, d.text, d.more)}>
                  <circle cx={x(i)} cy={y(d.value)} r={13} fill="transparent" />
                  <circle cx={x(i)} cy={y(d.value)} r={7} fill="#FFFFFF" />
                  <circle cx={x(i)} cy={y(d.value)} r={5} fill={d.bad ? token.warning : KEEP} />
                  {d.beside ? (
                    <Words x={x(i) + (late ? -12 : 12)} y={y(d.value) + 5} end={late} strong halo size={14}>
                      {d.beside}
                    </Words>
                  ) : null}
                  {d.label ? (
                    <Words x={x(i)} y={height - 6} middle>
                      {d.label}
                    </Words>
                  ) : null}
                </g>
              );
            })}
          </>
        );
      }}
    </Frame>
  );
}

/** The way a number went, small enough for a line of a table. */
export function Spark({
  points,
  label,
  width = 120,
  height = 36,
  fromZero = true,
  color = BASE,
}: {
  readonly points: readonly number[];
  readonly label: string;
  readonly width?: number;
  readonly height?: number;
  readonly fromZero?: boolean;
  readonly color?: string;
}) {
  if (points.length < 2) return null;
  const max = Math.max(...points);
  const min = fromZero ? Math.min(0, ...points) : Math.min(...points);
  const x = (i: number) => 3 + ((width - 10) * i) / (points.length - 1);
  const y = (v: number) => 4 + (height - 8) * (1 - (v - min) / (max - min || 1));
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className="spark"
    >
      <path
        d={points.map((v, i) => `${i ? "L" : "M"}${n1(x(i))} ${n1(y(v))}`).join("")}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <circle cx={x(points.length - 1)} cy={y(points.at(-1) ?? 0)} r={4} fill={KEEP} />
    </svg>
  );
}
