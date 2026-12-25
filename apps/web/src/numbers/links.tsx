import Link from "next/link";
import type { ReactNode } from "react";

/** Two or three views of one page, each with an address of its own, so "back" and a sent link show the same. */
export const ViewLinks = ({
  label,
  views,
}: {
  readonly label: string;
  readonly views: readonly {
    readonly label: ReactNode;
    readonly to: string;
    readonly on: boolean;
    readonly off?: boolean;
  }[];
}) => (
  <nav aria-label={label} className="segments segments--links">
    {views.map((v) =>
      v.off ? (
        <span key={v.to} aria-disabled="true">
          {v.label}
        </span>
      ) : (
        <Link key={v.to} href={v.to} scroll={false} aria-current={v.on ? "page" : undefined}>
          {v.label}
        </Link>
      ),
    )}
  </nav>
);

/** The same page about another thing: another coffee, another month. */
export const ChipLinks = ({
  label,
  links,
}: {
  readonly label: string;
  readonly links: readonly { readonly label: ReactNode; readonly to: string; readonly on: boolean }[];
}) => (
  <nav aria-label={label} className="chips">
    {links.map((l) => (
      <Link
        key={l.to}
        href={l.to}
        scroll={false}
        aria-current={l.on ? "page" : undefined}
        className={`btn btn--small ${l.on ? "btn--chosen" : "btn--chip"}`}
      >
        {l.label}
      </Link>
    ))}
  </nav>
);
