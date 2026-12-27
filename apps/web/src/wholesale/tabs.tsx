import type { Work } from "@eightblocks/contracts";
import { ButtonLink, Row } from "@eightblocks/ui";
import { paths } from "../paths";

const TABS = [
  ["accounts", "Accounts", "wholesale"],
  ["prices", "Price list", "wholesale/prices"],
  ["week", "Regular orders", "wholesale/week"],
  ["invoices", "Invoices", "wholesale/invoices"],
] as const;
export type WholesaleTab = (typeof TABS)[number][0];

/** The four pages of wholesale (Web 13.4 to 13.7). Whoever packs sees the week, an accountant the invoices. */
export function WholesaleTabs({ work, on }: { readonly work: Work; readonly on: WholesaleTab }) {
  const may = (tab: WholesaleTab): boolean =>
    work.role === "staff" ? tab === "week" : work.role === "accountant" ? tab === "invoices" : true;
  const shown = TABS.filter(([tab]) => may(tab));
  if (shown.length < 2) return null;
  return (
    <Row gap={10} wrap as="nav" aria-label="Wholesale">
      {shown.map(([tab, name, to]) => (
        <ButtonLink key={tab} look={tab === on ? "chosen" : "chip"} small to={paths.shop(work.slug, to)}>
          {name}
        </ButtonLink>
      ))}
    </Row>
  );
}
