import Link from "next/link";
import type { CSSProperties, ElementType, ReactNode } from "react";
import { cx, type Pair, pair, pairOfNumbers } from "./pair";

interface Base {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly as?: ElementType;
  readonly id?: string;
  /** What a screen reader calls it, for a part of a page that has no heading of its own or more than one form. */
  readonly "aria-label"?: string;
}

/** One below the other. */
export function Stack({
  gap,
  as: Tag = "div",
  className,
  style,
  ...rest
}: Base & { readonly gap?: Pair<number> }) {
  return <Tag className={cx("stack", className)} style={{ ...pair("g", gap), ...style }} {...rest} />;
}

/** One beside the other. */
export function Row({
  gap,
  wrap,
  between,
  align,
  as: Tag = "div",
  className,
  style,
  ...rest
}: Base & {
  readonly gap?: Pair<number>;
  readonly wrap?: boolean;
  readonly between?: boolean;
  readonly align?: "top" | "baseline" | "end";
}) {
  return (
    <Tag
      className={cx(
        "row",
        wrap && "row--wrap",
        between && "row--between",
        align && `row--${align}`,
        className,
      )}
      style={{ ...pair("g", gap), ...style }}
      {...rest}
    />
  );
}

export function Grid({
  cols,
  gap,
  rowGap,
  as: Tag = "div",
  className,
  style,
  ...rest
}: Base & { readonly cols: Pair<number>; readonly gap?: Pair<number>; readonly rowGap?: number }) {
  return (
    <Tag
      className={cx("grid", className)}
      style={{
        ...pairOfNumbers("cols", cols),
        ...pair("g", gap),
        ...(rowGap === undefined ? {} : { rowGap }),
        ...style,
      }}
      {...rest}
    />
  );
}

/** The width of a page, with its margins. */
export function Wrap({ max, className, style, ...rest }: Base & { readonly max?: number }) {
  return (
    <div
      className={cx("wrap", className)}
      style={{ ...(max ? ({ "--max": `${max}px` } as CSSProperties) : {}), ...style }}
      {...rest}
    />
  );
}

/** A title, what belongs to it, and at the right a way to see more. */
export function Section({
  title,
  sub,
  more,
  children,
  id,
}: {
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  readonly more?: { readonly label: string; readonly to: string };
  readonly children: ReactNode;
  readonly id?: string;
}) {
  return (
    <section className="section" id={id}>
      <div className="section__head">
        <div className="stack" style={{ "--g": "6px" } as CSSProperties}>
          <h2 className="title title--section">{title}</h2>
          {sub ? <p className="t t--muted">{sub}</p> : null}
        </div>
        {more ? (
          <Link className="section__more" href={more.to}>
            {more.label}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** The main part and a narrow one beside it. On a phone they stand below each other. */
export function Split({
  children,
  side,
  width = 360,
  gap,
  sideFirst,
}: {
  readonly children: ReactNode;
  readonly side: ReactNode;
  readonly width?: number;
  readonly gap?: Pair<number>;
  /** On a phone the narrow part comes first. */
  readonly sideFirst?: boolean;
}) {
  return (
    <div
      className={cx("split", sideFirst && "split--side-first")}
      style={{ ...pair("g", gap ?? [24, 48]), "--side": `${width}px` } as CSSProperties}
    >
      <div className="split__main">{children}</div>
      <div className="split__side">{side}</div>
    </div>
  );
}

/** A quiet panel. */
export const Panel = ({ className, as: Tag = "div", ...rest }: Base) => (
  <Tag className={cx("panel", className)} {...rest} />
);
/** A part of a page under a dark line. */
export const Lined = ({ className, as: Tag = "div", ...rest }: Base) => (
  <Tag className={cx("lined", className)} {...rest} />
);
export const Rule = () => <hr className="rule" />;

/** Only on one of the two. The other one does not exist for a screen reader either. */
export const OnPhone = ({ children }: { readonly children: ReactNode }) => (
  <div className="on-phone">{children}</div>
);
export const OnComputer = ({ children }: { readonly children: ReactNode }) => (
  <div className="on-computer">{children}</div>
);
