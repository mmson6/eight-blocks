import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { cx } from "../kit/pair";
import { KEEP, OUT, RAMP, SOFT } from "./colors";
import { onColor, tip } from "./scale";

// Charts of plain boxes. They need no measuring, so the server draws them.

export interface LegendItem {
  readonly name: ReactNode;
  readonly color: string;
  /** A line instead of a block. */
  readonly line?: boolean;
  readonly value?: ReactNode;
}
export const Legend = ({ items }: { readonly items: readonly LegendItem[] }) => (
  <ul className="legend">
    {items.map((i, n) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: a legend keeps its order
      <li key={n}>
        <span
          className={cx("legend__mark", i.line && "legend__mark--line")}
          style={{ background: i.color }}
        />
        {i.name}
        {i.value === undefined ? null : <strong className="num">{i.value}</strong>}
      </li>
    ))}
  </ul>
);

export interface Part {
  readonly name: string;
  readonly value: number;
  readonly color: string;
  readonly text: string;
}
/** One whole in parts. `width`: about how wide it stands, so that only words that fit are written into it. */
export function SegBar({
  parts,
  label,
  height = 28,
  width = 350,
  of = "",
  words = true,
}: {
  readonly parts: readonly Part[];
  readonly label: string;
  readonly height?: number;
  readonly width?: number;
  /** "of this coffee" */
  readonly of?: string;
  readonly words?: boolean;
}) {
  const shown = parts.filter((p) => p.value > 0);
  const whole = shown.reduce((n, p) => n + p.value, 0);
  return (
    <div
      className="segbar"
      style={{ height }}
      role="img"
      aria-label={`${label}: ${shown.map((p) => `${p.name} ${p.text}`).join(", ")}`}
    >
      {shown.map((p) => {
        const fits = words && (width * p.value) / whole > p.text.length * 8.2 + 10;
        return (
          <span
            key={p.name}
            {...tip(p.name, p.text, `${Math.round((p.value / whole) * 100)}%${of ? ` ${of}` : ""}`)}
            style={{ flex: `${p.value} 1 0`, background: p.color, color: onColor(p.color) }}
          >
            {fits ? p.text : ""}
          </span>
        );
      })}
    </div>
  );
}

export interface BarRow {
  readonly name: string;
  readonly sub?: ReactNode;
  readonly value: number;
  readonly text: string;
  /** A thin mark on the bar: what is usual. */
  readonly usual?: number;
  readonly usualText?: string;
  readonly color?: string;
  /** The name leads there. */
  readonly to?: string;
}
/** One bar for each line. */
export function HBars({
  rows,
  max,
  nameWidth = 210,
  valueWidth = 92,
  label,
}: {
  readonly rows: readonly BarRow[];
  readonly max?: number;
  readonly nameWidth?: number;
  readonly valueWidth?: number;
  readonly label: string;
}) {
  const top = max ?? Math.max(1e-9, ...rows.map((r) => Math.max(r.value, r.usual ?? 0))) * 1.02;
  return (
    <ul
      className="hbars"
      aria-label={label}
      style={{ "--name": `${nameWidth}px`, "--value": `${valueWidth}px` } as CSSProperties}
    >
      {rows.map((r) => (
        <li key={r.name}>
          <span className="hbars__name">
            <strong>
              {r.to ? (
                <Link className="inline" href={r.to}>
                  {r.name}
                </Link>
              ) : (
                r.name
              )}
            </strong>
            {r.sub ? <small>{r.sub}</small> : null}
          </span>
          <span
            className="hbars__bar"
            aria-hidden="true"
            {...tip(r.name, r.text, r.usualText && `Usual: ${r.usualText}`)}
          >
            <span
              style={{
                width: `${Math.max(0.6, (Math.max(0, r.value) / top) * 100)}%`,
                background: r.color ?? KEEP,
              }}
            />
            {r.usual === undefined ? null : (
              <span className="mark" style={{ left: `${(r.usual / top) * 100}%` }} />
            )}
          </span>
          <span className="hbars__value num">{r.text}</span>
        </li>
      ))}
    </ul>
  );
}

export interface FallRow {
  readonly name: string;
  readonly sub?: ReactNode;
  /** Always positive, except what is left. */
  readonly value: number;
  readonly text: string;
  readonly kind: "in" | "out" | "left";
  readonly color?: string;
}
/**
 * From sales down to what is left. A week that cost money ends left of the zero line: what is missing is an outline,
 * not a color.
 */
export function Falls({ rows, label }: { readonly rows: readonly FallRow[]; readonly label: string }) {
  const sales = rows.reduce((n, r) => n + (r.kind === "in" ? r.value : 0), 0);
  const end = rows.reduce((n, r) => n + (r.kind === "in" ? r.value : r.kind === "out" ? -r.value : 0), 0);
  const below = Math.max(0, -end);
  const whole = Math.max(1, sales + below);
  let at = 0;
  return (
    <ul className="falls" aria-label={label}>
      {rows.map((r) => {
        let left: number;
        if (r.kind === "in") {
          left = at;
          at += r.value;
        } else if (r.kind === "left") {
          left = Math.min(0, r.value);
        } else {
          at -= r.value;
          left = below > 0 ? at : Math.max(0, at);
        }
        const missing = r.kind === "left" && r.value < 0;
        return (
          <li key={r.name} className={r.kind === "out" ? undefined : "falls__sum"}>
            <span className="hbars__name">
              <strong>{r.name}</strong>
              {r.sub ? <small>{r.sub}</small> : null}
            </span>
            <span
              className="falls__bar"
              aria-hidden="true"
              {...tip(r.name, r.text, sales > 0 && `${Math.round((r.value / sales) * 100)}% of sales`)}
            >
              <span
                className={cx(missing && "falls__missing", r.kind === "out" && "falls__out")}
                style={{
                  left: `${((left + below) / whole) * 100}%`,
                  width: `${Math.max(0.5, (Math.abs(r.value) / whole) * 100)}%`,
                  ...(missing ? {} : { background: r.kind === "out" ? (r.color ?? OUT[1]) : KEEP }),
                }}
              />
              {below > 0 ? (
                <span className="falls__zero" style={{ left: `${(below / whole) * 100}%` }} />
              ) : null}
            </span>
            <span className="falls__value num">
              {r.kind === "out" ? "−" : ""}
              {r.text}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** How much of something is there. */
export function Meter({
  value,
  max,
  label,
  color = KEEP,
  mark,
  height = 12,
}: {
  readonly value: number;
  readonly max: number;
  readonly label: string;
  readonly color?: string;
  readonly mark?: number;
  readonly height?: number;
}) {
  const share = (v: number) => `${Math.min(100, Math.max(0, (v / Math.max(max, 1e-9)) * 100))}%`;
  return (
    <div className="meter" role="img" aria-label={label} style={{ height, background: SOFT }} {...tip(label)}>
      <span style={{ width: share(value), background: color }} />
      {mark === undefined ? null : <span className="mark" style={{ left: share(mark) }} />}
    </div>
  );
}

export interface HeatRow {
  readonly name: string;
  /** On a phone. */
  readonly short?: string;
  readonly cells: readonly { readonly value: number | null; readonly text: string; readonly tip?: string }[];
}
const Both = ({ name, short }: { readonly name: string; readonly short: string | undefined }) =>
  short && short !== name ? (
    <>
      <span className="on-phone">{short}</span>
      <span className="on-computer">{name}</span>
    </>
  ) : (
    name
  );

/** A grid of amounts, darker is more. */
export function Heat({
  rows,
  columns,
  short,
  label,
  min,
  nameWidth = [86, 200],
  center,
  blank,
  height = 44,
}: {
  readonly rows: readonly HeatRow[];
  readonly columns: readonly string[];
  /** The names of the columns on a phone. */
  readonly short?: readonly string[];
  readonly label: string;
  readonly min?: number;
  readonly nameWidth?: readonly [phone: number, computer: number];
  readonly center?: boolean;
  /** Only the color, the number on pointing at it. */
  readonly blank?: boolean;
  readonly height?: number;
}) {
  const all = rows.flatMap((r) => r.cells.flatMap((c) => (c.value === null ? [] : [c.value])));
  const top = Math.max(...all, 0);
  const low = min ?? Math.min(...all, top);
  const step = (v: number): string =>
    RAMP[Math.max(0, Math.min(6, Math.floor(((v - low) / (top - low || 1)) * 6.999)))] ?? RAMP[0];
  return (
    <div className="table-scroll">
      <table
        className={cx("heat", center && "heat--center")}
        style={
          {
            "--name": `${nameWidth[0]}px`,
            "--name-c": `${nameWidth[1]}px`,
            "--h": `${height}px`,
          } as CSSProperties
        }
      >
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            <td />
            {columns.map((c, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: columns keep their order
              <th key={i} scope="col">
                <Both name={c} short={short?.[i]} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row">
                <Both name={r.name} short={r.short} />
              </th>
              {r.cells.map((c, i) => {
                const fill = c.value === null ? null : step(c.value);
                return (
                  <td
                    // biome-ignore lint/suspicious/noArrayIndexKey: cells keep their order
                    key={i}
                    {...tip(`${r.name}, ${columns[i]}`, c.tip ?? c.text)}
                    style={fill ? { background: fill, color: onColor(fill) } : undefined}
                    className={fill ? undefined : "heat__none"}
                  >
                    {blank ? <span className="sr-only">{c.text}</span> : c.text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
