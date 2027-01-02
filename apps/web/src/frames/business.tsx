import type { CompanyPage } from "@eightblocks/contracts";
import { STOP_LATE_DAYS } from "@eightblocks/core/live";
import { ButtonLink, IconButton, Muted, Note, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { LogoPicture } from "./logo";

export type BusinessEntry =
  "Order" | "Regular orders" | "Event order" | "Roasters" | "Invoices" | "Business details";
export const BUSINESS_MENU: readonly (readonly [name: BusinessEntry, to: string, says: string])[] = [
  ["Order", "order", "5 lb bags, from any number of roasters"],
  ["Regular orders", "regular", "The same bags every week, or every other"],
  ["Event order", "event", "A lot of coffee for one day"],
  ["Roasters", "roasters", "Who supplies businesses near you"],
  ["Invoices", "invoices", "One a month for all of them"],
  ["Business details", "details", "Address, sales tax, and who may order"],
];

/** Every page of somebody who buys for an office or a café (Web 13.8 to 13.14). */
export function BusinessPage({
  company,
  on,
  title,
  sub,
  actions,
  back,
  blocked,
  children,
}: {
  readonly company: CompanyPage;
  /** Its line in the menu. */
  readonly on?: BusinessEntry;
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  readonly actions?: ReactNode;
  /** On a phone the arrow leads there. A path inside the business. */
  readonly back?: string;
  /** Something is ordered on this page, and a late invoice of ours stands in the way. */
  readonly blocked?: boolean;
  readonly children: ReactNode;
}) {
  const { slug, unpaid } = company;
  const { name } = company.details;
  return (
    <div className="shop">
      <header className="shop__head">
        <div className="row">
          {back === undefined ? null : (
            <IconButton icon="back" label="Back" to={paths.business(slug, back)} className="shop__back" />
          )}
          <Link href={paths.business(slug, "order")} className="shop__name shop__name--long">
            {name}, wholesale
          </Link>
        </div>
        <IconButton icon="menu" label="Menu" size={24} to={paths.business(slug, "menu")} />
      </header>
      <aside className="shop__side">
        <Link href={paths.home} className="head__logo">
          <LogoPicture />
        </Link>
        <div className="stack" style={{ gap: 4 }}>
          <strong>{name}</strong>
          <Muted>Wholesale buyer</Muted>
        </div>
        <nav aria-label="Main">
          <ul>
            {BUSINESS_MENU.map(([entry, to]) => (
              <li key={entry}>
                <Link
                  href={paths.business(slug, to)}
                  aria-current={entry === on ? "page" : undefined}
                  prefetch={false}
                >
                  {entry}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <Link href={paths.home} className="shop__other">
          Coffee for yourself
        </Link>
      </aside>
      <main id="main" className="shop__main">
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
        {blocked && unpaid ? (
          <Note kind="bad" title={`Invoice ${unpaid} is more than ${w.span(STOP_LATE_DAYS)} late`}>
            <span>You can order again as soon as it is paid. By card that is the same minute.</span>
            <div style={{ paddingTop: 8 }}>
              <ButtonLink look="second" small to={paths.business(slug, `invoices/${unpaid}`)}>
                Pay it
              </ButtonLink>
            </div>
          </Note>
        ) : null}
        {children}
      </main>
    </div>
  );
}
