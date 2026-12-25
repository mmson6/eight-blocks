import type { OurMenu } from "@hereabouts/contracts";
import { cx, IconButton, Muted, ToolTitle } from "@hereabouts/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { ourMenu } from "../server/ours";
import { type OurEntry, oursMenu } from "./ours-nav";

export const OurLines = ({ menu, on }: { readonly menu: OurMenu; readonly on?: OurEntry | undefined }) => (
  <nav aria-label="Main">
    {oursMenu(menu).map((group) => (
      <ul key={group[0]?.[0]}>
        {group.map(([name, to, n]) => (
          <li key={name}>
            <Link href={paths.admin(to)} aria-current={name === on ? "page" : undefined}>
              {name}
              {n ? <strong>{n}</strong> : null}
            </Link>
          </li>
        ))}
      </ul>
    ))}
  </nav>
);

/** One of our own pages: dark at the side, so nobody takes it for a page of a shop. */
export async function OursPage({
  on,
  title,
  sub,
  actions,
  back,
  children,
}: {
  readonly on: OurEntry;
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  readonly actions?: ReactNode;
  /** On a phone the arrow leads there. A path inside our pages. */
  readonly back?: string;
  readonly children: ReactNode;
}) {
  const menu = await ourMenu();
  const up = back ?? (on === "Overview" ? null : "");
  return (
    <div className="shop shop--ours">
      <header className="shop__head">
        <div className="row">
          {up === null ? null : (
            <IconButton icon="back" label="Back" to={paths.admin(up)} className="shop__back" />
          )}
          <Link href={paths.admin()} className="shop__name">
            Admin, {menu.place}
          </Link>
        </div>
        <IconButton icon="menu" label="Menu" size={24} to={paths.admin("menu")} />
      </header>
      <aside className="shop__side">
        <Link href={paths.admin()} className="head__logo">
          <img src="/hereabouts-logo-horizontal-white.svg" alt="Hereabouts" width={141} height={26} />
        </Link>
        <span>Admin, {menu.place}</span>
        <OurLines menu={menu} on={on} />
      </aside>
      <main id="main" className={cx("shop__main")}>
        <div className="bar">
          <div className="stack" style={{ gap: 8 }}>
            <ToolTitle>{title}</ToolTitle>
            {sub ? (
              <Muted as="p" size={[16, 17]}>
                {sub}
              </Muted>
            ) : null}
          </div>
          {actions ? <div className="bar__actions">{actions}</div> : null}
        </div>
        {children}
      </main>
    </div>
  );
}
