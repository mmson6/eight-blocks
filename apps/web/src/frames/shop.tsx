import type { Work } from "@hereabouts/contracts";
import { cx, IconButton, Muted, State, ToolTitle } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import Link from "next/link";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { menuOf, type ShopEntry, tabsOf } from "./shop-nav";
import { Tabs } from "./tabs";

/** "Taking orders", and why not. */
export function ShopState({ work }: { readonly work: Work }) {
  if (work.status === "page_only" || work.status === "onboarding") return <State>Page only</State>;
  if (work.status === "offboarded") return <State>Closed here</State>;
  return work.takesOrders ? (
    <State tone="good">Taking orders</State>
  ) : (
    <State tone="look">Orders paused</State>
  );
}

/** Every page of a shop: its name and state, the menu, the title with what one can do here. */
export function ShopPage({
  work,
  on,
  title,
  sub,
  actions,
  back,
  tab,
  children,
}: {
  readonly work: Work;
  /** Its line in the menu. */
  readonly on?: ShopEntry;
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  readonly actions?: ReactNode;
  /** On a phone the arrow in the header leads there. A path inside the shop. */
  readonly back?: string;
  /** The address inside the shop of the tab that is open. */
  readonly tab?: string;
  readonly children: ReactNode;
}) {
  const menu = menuOf(work);
  return (
    <div className="shop">
      <header className="shop__head">
        <div className="row">
          {back === undefined ? null : (
            <IconButton icon="back" label="Back" to={paths.shop(work.slug, back)} className="shop__back" />
          )}
          <Link href={paths.shop(work.slug)} className="shop__name">
            {work.name}
          </Link>
        </div>
        <IconButton icon="menu" label="Menu" size={24} to={paths.shop(work.slug, "menu")} />
      </header>
      <aside className="shop__side">
        <Link href={paths.shop(work.slug)} className="head__logo">
          <img src="/hereabouts-logo-horizontal.svg" alt="Hereabouts" width={141} height={26} />
        </Link>
        <div className="stack" style={{ gap: 4 }}>
          <strong>{work.name}</strong>
          <span>
            <ShopState work={work} />
          </span>
        </div>
        <nav aria-label="Main">
          {menu.map((group) => (
            <ul key={group.name}>
              {group.lines.map((line) => (
                <li key={line.name}>
                  <Link
                    href={paths.shop(work.slug, line.to)}
                    aria-current={line.name === on ? "page" : undefined}
                  >
                    {line.name}
                    {line.count ? <strong>{line.count}</strong> : null}
                  </Link>
                </li>
              ))}
            </ul>
          ))}
        </nav>
        {work.others ? (
          <Link href="/roaster" className="shop__other">
            Another shop
          </Link>
        ) : null}
      </aside>
      <main id="main" className={cx("shop__main", tab !== undefined && "shop__main--tabs")}>
        {work.lookingUntil ? (
          <p className="looking">
            <span>
              You look at this as Hereabouts, until{" "}
              {w.dayAndTime(work.lookingUntil, work.timeZone, work.today)}. Nothing here can be changed, and
              every page you open is written down.
            </span>
            <Link href={paths.admin(`roasteries/${work.slug}`)}>Back to our pages</Link>
          </p>
        ) : null}
        {tab === undefined || !on ? null : (
          <Tabs
            label={on}
            open={paths.shop(work.slug, tab)}
            tabs={tabsOf(on).map(([name, to]) => ({ name, to: paths.shop(work.slug, to) }))}
          />
        )}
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
