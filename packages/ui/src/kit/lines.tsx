import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { cx, type Pair, pair } from "./pair";

/** A list in which every line may have something to do at its right: the everyday list of a shop. */
export const Lines = ({
  label,
  children,
  className,
}: {
  readonly label?: string;
  readonly children: ReactNode;
  readonly className?: string;
}) => (
  <ul className={cx("rows", className)} aria-label={label}>
    {children}
  </ul>
);

export function Line({
  title,
  sub,
  to,
  value,
  children,
  below,
}: {
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  /** The words of the line lead there. */
  readonly to?: string | undefined;
  readonly value?: ReactNode;
  /** The button at the right. */
  readonly children?: ReactNode;
  /** There is more than one button. On a phone they stand below the words. */
  readonly below?: boolean;
}) {
  const words = (
    <>
      <span className="t t--strong">{title}</span>
      {sub ? (
        <span className="t t--muted" style={{ "--z": "14px" } as CSSProperties}>
          {sub}
        </span>
      ) : null}
    </>
  );
  return (
    <li className={below ? "rows__below" : undefined}>
      {to ? (
        <Link href={to} className="rows__words">
          {words}
        </Link>
      ) : (
        <span className="rows__words">{words}</span>
      )}
      {value === undefined ? null : <span className="num t--nowrap">{value}</span>}
      {children}
    </li>
  );
}

export interface Tile {
  readonly name: ReactNode;
  readonly value: ReactNode;
  readonly sub?: ReactNode;
}
/** A few numbers beside each other, two in a row on a phone. */
export const Tiles = ({ tiles, across }: { readonly tiles: readonly Tile[]; readonly across?: number }) => (
  <dl className="tiles" style={{ "--n": across ?? tiles.length } as CSSProperties}>
    {tiles.map((t, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: tiles keep their order
      <div key={i}>
        <dt>{t.name}</dt>
        <dd className="amount num">{t.value}</dd>
        {t.sub ? <dd className="tiles__sub">{t.sub}</dd> : null}
      </div>
    ))}
  </dl>
);

/** Two halves of a page. On a phone one below the other. */
export const Halves = ({
  children,
  gap = [36, 64],
  wide,
}: {
  readonly children: ReactNode;
  readonly gap?: Pair<number>;
  /** The first one is wider: 1.4 to 1. */
  readonly wide?: number;
}) => (
  <div className="halves" style={{ ...pair("g", gap), "--first": `${wide ?? 1}fr` } as CSSProperties}>
    {children}
  </div>
);
