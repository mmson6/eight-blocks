import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { cx, type Pair, pair } from "./pair";

/** A small dot and a word: "Taking orders". */
export const State = ({
  children,
  tone,
}: {
  readonly children: ReactNode;
  readonly tone?: "good" | "bad" | "look" | "on";
}) => <span className={cx("state", tone && `state--${tone}`)}>{children}</span>;

const NOTE_ICONS: Readonly<Record<"info" | "bad" | "look" | "calm", IconName>> = {
  info: "cal",
  bad: "alert",
  look: "alert",
  calm: "check",
};

/** Something this person should read now. */
export function Note({
  kind = "info",
  title,
  children,
  icon,
  live = true,
}: {
  readonly kind?: "info" | "bad" | "look" | "calm";
  readonly title?: ReactNode;
  readonly children?: ReactNode;
  readonly icon?: IconName;
  /** A screen reader says it when it appears. */
  readonly live?: boolean;
}) {
  return (
    <div
      className={cx("note", kind !== "info" && `note--${kind}`)}
      role={live ? (kind === "bad" ? "alert" : "status") : undefined}
    >
      <span className="note__icon">
        <Icon name={icon ?? NOTE_ICONS[kind]} />
      </span>
      <div className="note__body">
        {title ? <strong>{title}</strong> : null}
        {children}
      </div>
    </div>
  );
}

export type Fact = readonly [name: ReactNode, value: ReactNode] | null | false;

/** Names and values, a thin line above each. */
export function Facts({ rows, sentences }: { readonly rows: readonly Fact[]; readonly sentences?: boolean }) {
  return (
    <dl className={cx("facts", sentences && "facts--sentences")}>
      {rows.map((row, i) =>
        row ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a list that never changes its order
          <div key={i}>
            <dt>{row[0]}</dt>
            <dd>{row[1]}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

export interface MoneyRow {
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** `ours`: we pay it. `sum`: a total in the list. `total`: the last line, large. */
  readonly kind?: "ours" | "sum" | "total";
}

/** A browser may break a line behind the minus of "−$62.93". */
const isOneAmount = (value: ReactNode): boolean => typeof value === "string" && !value.includes(" ");

export function Money({ rows }: { readonly rows: readonly (MoneyRow | null | false)[] }) {
  return (
    <dl className="money">
      {rows.map((row, i) =>
        row ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a list that never changes its order
          <div key={i} className={row.kind && `money__${row.kind}`}>
            <dt>{row.label}</dt>
            <dd className={cx("num", isOneAmount(row.value) && "t--nowrap")}>
              {row.kind === "total" ? <span className="amount">{row.value}</span> : row.value}
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

export interface Step {
  readonly name: ReactNode;
  readonly detail?: ReactNode;
  readonly state: "done" | "next" | "later";
}
/** What happened, what comes next. `across`: side by side on a computer. */
export function Timeline({ steps, across }: { readonly steps: readonly Step[]; readonly across?: boolean }) {
  return (
    <ol className={cx("timeline", across && "timeline--across")}>
      {steps.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: steps in time keep their order
        <li key={i} className={`is-${s.state}`} aria-current={s.state === "next" ? "step" : undefined}>
          <span className="timeline__mark" />
          <span className="timeline__text">
            <span className="t t--strong" style={{ "--z": "15px" } as CSSProperties}>
              {s.name}
            </span>
            {s.detail ? (
              <span className="t t--muted" style={{ "--z": "14px" } as CSSProperties}>
                {s.detail}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

export interface Column {
  readonly name: ReactNode;
  readonly right?: boolean;
  readonly width?: string;
}
export interface TableRow {
  readonly key: string;
  readonly cells: readonly ReactNode[];
  /** The same row on a phone: a title, small print, a value at the right. */
  readonly phone?: {
    readonly title: ReactNode;
    readonly sub?: ReactNode;
    readonly value?: ReactNode;
    readonly under?: ReactNode;
    readonly action?: ReactNode;
  };
}
/**
 * A table on a computer. On a phone a list of lines, if the rows say how they look there. `cards` is for rows with
 * fields in them: on a phone every cell stands under the name of its column, and no field is on the page twice.
 */
export function Table({
  columns,
  rows,
  foot,
  phoneFoot,
  caption,
  cards,
}: {
  readonly columns: readonly Column[];
  readonly rows: readonly TableRow[];
  readonly foot?: readonly ReactNode[];
  /** The last line on a phone. Without it: the first cell of `foot` and its last number. */
  readonly phoneFoot?: Pick<NonNullable<TableRow["phone"]>, "title" | "sub" | "value">;
  readonly caption: string;
  readonly cards?: boolean;
}) {
  const lines = !cards && rows.length > 0 && rows.every((r) => r.phone);
  // A browser forgets that something is a table when it is drawn as cards. The roles say it again.
  const role = (name: string) => (cards ? { role: name } : {});
  const right = (i: number) => (columns[i]?.right ? "right" : undefined);
  // A minus sign stays with its amount.
  const isAmount = (cell: ReactNode) => typeof cell === "string" && /^[−-]?[$\d][\d.,]*%?$/.test(cell);
  const look = (i: number, cell: ReactNode) => cx(right(i), isAmount(cell) && "t--nowrap") || undefined;
  const last =
    phoneFoot ??
    (foot
      ? { title: foot[0], sub: null, value: foot.findLast((cell, i) => columns[i]?.right && cell) }
      : null);
  return (
    <>
      {lines ? (
        <ul className="lines on-phone" aria-label={caption}>
          {rows.map((r) => (
            <li key={r.key}>
              <span className="grow stack">
                <span className="t t--strong">{r.phone?.title}</span>
                {r.phone?.sub ? (
                  <span className="t t--muted" style={{ "--z": "14px" } as CSSProperties}>
                    {r.phone.sub}
                  </span>
                ) : null}
              </span>
              {r.phone?.value || r.phone?.under ? (
                <span className="stack t--right num">
                  <span className="t t--strong t--nowrap">{r.phone.value}</span>
                  <span className="t t--muted t--nowrap" style={{ "--z": "14px" } as CSSProperties}>
                    {r.phone.under}
                  </span>
                </span>
              ) : null}
              {r.phone?.action}
            </li>
          ))}
          {last ? (
            <li className="lines__sum">
              <span className="grow stack">
                <span className="t t--strong">{last.title}</span>
                {last.sub ? (
                  <span className="t t--muted" style={{ "--z": "14px" } as CSSProperties}>
                    {last.sub}
                  </span>
                ) : null}
              </span>
              <span className="t t--strong t--nowrap num">{last.value}</span>
            </li>
          ) : null}
        </ul>
      ) : null}
      <div className={cx("table-scroll", lines && "on-computer")}>
        <table className={cx("table", cards && "table--cards")} {...role("table")}>
          <caption className="sr-only">{caption}</caption>
          <thead {...role("rowgroup")}>
            <tr {...role("row")}>
              {columns.map((c, i) => (
                <th
                  // biome-ignore lint/suspicious/noArrayIndexKey: columns keep their order
                  key={i}
                  scope="col"
                  className={right(i)}
                  style={c.width ? { width: c.width } : undefined}
                  {...role("columnheader")}
                >
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody {...role("rowgroup")}>
            {rows.map((r) => (
              <tr key={r.key} {...role("row")}>
                {r.cells.map((cell, i) =>
                  i === 0 ? (
                    // biome-ignore lint/suspicious/noArrayIndexKey: cells keep their order
                    <th key={i} scope="row" {...role("rowheader")}>
                      {cell}
                    </th>
                  ) : (
                    // biome-ignore lint/suspicious/noArrayIndexKey: cells keep their order
                    <td key={i} className={look(i, cell)} {...role("cell")}>
                      {cards ? (
                        <span className="table__name" aria-hidden="true">
                          {columns[i]?.name}
                        </span>
                      ) : null}
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
          {foot ? (
            <tfoot>
              <tr>
                {foot.map((cell, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: cells keep their order
                  <td key={i} className={look(i, cell)}>
                    {cell}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </>
  );
}

export function Crumbs({
  path,
}: {
  readonly path: readonly { readonly name: string; readonly to?: string }[];
}) {
  return (
    <nav aria-label="You are here" className="crumbs">
      {path.map((p, i) => (
        <span key={p.name} className="row" style={{ "--g": "8px" } as CSSProperties}>
          {p.to ? <Link href={p.to}>{p.name}</Link> : <span aria-current="page">{p.name}</span>}
          {i < path.length - 1 ? <span aria-hidden="true">/</span> : null}
        </span>
      ))}
    </nav>
  );
}

/** A picture that fills its frame. Without one the name stands there, never a broken picture. */
export function Photo({
  photo,
  name,
  height,
  width,
  className,
  decorative,
  priority,
  position,
}: {
  readonly photo: { readonly url: string; readonly alt: string } | null;
  readonly name: string;
  readonly height: Pair<number>;
  readonly width?: Pair<number | string>;
  readonly className?: string;
  /** The name stands beside it already. */
  readonly decorative?: boolean;
  /** Visible at once, so it is loaded first. */
  readonly priority?: boolean;
  readonly position?: string;
}) {
  const style = { ...pair("ph", height), ...pair("pw", width ?? "100%") } as CSSProperties;
  if (!photo) {
    return (
      <span
        className={cx("photo photo--none photo--sized", className)}
        style={style}
        aria-hidden={decorative}
      >
        {name}
      </span>
    );
  }
  return (
    <img
      className={cx("photo photo--sized", className)}
      src={photo.url}
      alt={decorative ? "" : photo.alt}
      style={position ? { ...style, objectPosition: position } : style}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
    />
  );
}

export const Progress = ({ share, label }: { readonly share: number; readonly label: string }) => (
  <div
    className="progress"
    role="progressbar"
    aria-label={label}
    aria-valuemin={0}
    aria-valuemax={100}
    aria-valuenow={Math.round(share * 100)}
  >
    <span style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} />
  </div>
);
