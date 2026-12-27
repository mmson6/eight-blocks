import { getStatement } from "@eightblocks/contracts";
import { Facts, Icon, Muted, SmallTitle, Split, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { BROUGHT_BY, less, OTHER_LINES, type Statement, taxTime } from "../../../../../src/money/money-words";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, seesMoney, workFor } from "../../../../../src/server/work";
import { PrintPage } from "../../../../../src/work/buttons";

export const metadata: Metadata = { title: "Statement" };

/** One payout, order by order. The total is the deposit at the bank (Web 9.2). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const work = await workFor(slug, `payouts/${id}`);
  only(seesMoney(work));
  const s = await askForPage(getStatement, { params: { shop: slug, id } }, paths.shop(slug, `payouts/${id}`));
  const { payout: p } = s;
  const year = p.until.slice(0, 4);
  const tax = s.kind === "sales_tax";
  const where = s.bankLast4 ? `the account ending ${s.bankLast4}` : "your bank";
  const sent = `${w.usd(p.cents)} to ${where} on ${w.day(p.arrivesOn, work.today)}`;
  return (
    <ShopPage
      work={work}
      on="Payouts"
      back="payouts"
      title={
        tax ? `Sales tax for ${taxTime(p.from, p.until, work.today)}` : `${w.days(p.from, p.until)}, ${year}`
      }
      sub={p.status === "failed" ? `${w.usd(p.cents)}, sent back by the bank` : sent}
      actions={
        <>
          <a className="btn btn--second btn--small" href={paths.shop(slug, `payouts/${id}/csv`)} download>
            <Icon name="down" size={18} />
            CSV
          </a>
          <PrintPage look="second" small>
            Print
          </PrintPage>
        </>
      }
    >
      <Stack gap={22} className="paper-table">
        {tax ? <TaxOrders s={s} /> : <Orders s={s} />}
        {s.others.length > 0 ? <Others s={s} /> : null}
        {tax ? (
          <Muted as="p" size={15} className="narrow-tool">
            Customers paid this tax on top of the coffee, and we kept it apart for you. It is not income. Put
            the orders from here on your own sales tax form, and pay it from this amount.
          </Muted>
        ) : (
          <Split
            width={340}
            gap={[24, 48]}
            side={
              <Muted as="p">
                Commission is on the price of the coffee, before any discount. Never on shipping or tax. The
                total above is the exact amount of the bank deposit on {w.day(p.arrivesOn, work.today)}.
              </Muted>
            }
          >
            <Facts
              rows={[
                ["Shipping customers paid", w.usd(s.shippingCents)],
                ["Labels you printed", less(s.labelsCents)],
                [
                  "Sales tax customers paid",
                  s.taxKeptUntil
                    ? `${w.usd(s.taxCents)}, set aside for you until ${w.day(s.taxKeptUntil, work.today)}`
                    : `${w.usd(s.taxCents)}. We file it for you`,
                ],
                ["First-order discounts, paid by us", w.usd(s.discountsCents)],
                [
                  "Taken off for mistakes of yours",
                  mistakes(s) === 0 ? "Nothing this time" : w.usd(mistakes(s)),
                ],
              ]}
            />
          </Split>
        )}
      </Stack>
    </ShopPage>
  );
}

/** "New, from Eight Blocks" inside a line. Our name keeps its letter. */
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
const mistakes = (s: Statement): number =>
  s.others.filter((o) => o.what === "refund" || o.what === "new_bag").reduce((sum, o) => sum + o.cents, 0);

function Orders({ s }: { readonly s: Statement }) {
  const { payout: p } = s;
  // An accountant sees no names.
  const names = s.orders.some((o) => o.customer !== null);
  if (s.orders.length === 0) return null;
  return (
    <Table
      caption="Every order of this payout"
      columns={[
        { name: "Date" },
        { name: "Order" },
        { name: names ? "Customer" : "Brought by" },
        { name: "Coffee", width: "23%" },
        { name: "Price", right: true },
        { name: "Commission", right: true },
        { name: "Card fee", right: true },
        { name: "You receive", right: true },
      ]}
      rows={s.orders.map((o) => ({
        key: o.number,
        cells: [
          w.monthDay(o.on),
          o.number,
          names ? (
            <Stack key="who">
              {o.customer}
              <Muted size={13}>{BROUGHT_BY[o.kind]}</Muted>
            </Stack>
          ) : (
            BROUGHT_BY[o.kind]
          ),
          o.coffee,
          w.usd(o.coffeeCents),
          less(o.commissionCents),
          less(o.cardFeeCents),
          w.usd(o.cents),
        ],
        phone: {
          title: `${o.customer ?? o.number}, ${o.coffee}`,
          sub: `${w.monthDay(o.on)}, ${lower(BROUGHT_BY[o.kind])}`,
          value: w.usd(o.cents),
          under: `of ${w.usd(o.coffeeCents)}`,
        },
      }))}
      foot={[
        "Total",
        w.count(p.orders, "order"),
        "",
        "",
        w.usd(p.coffeeCents),
        less(p.commissionCents),
        less(p.cardFeesCents),
        w.usd(p.coffeeCents - p.commissionCents - p.cardFeesCents),
      ]}
    />
  );
}

function TaxOrders({ s }: { readonly s: Statement }) {
  return (
    <Table
      caption="The sales tax of every order"
      columns={[
        { name: "Date" },
        { name: "Order" },
        { name: "Coffee", width: "40%" },
        { name: "Price", right: true },
        { name: "Sales tax", right: true },
      ]}
      rows={s.orders.map((o) => ({
        key: o.number,
        cells: [w.monthDay(o.on), o.number, o.coffee, w.usd(o.coffeeCents), w.usd(o.cents)],
        phone: { title: o.coffee, sub: `${w.monthDay(o.on)}, ${o.number}`, value: w.usd(o.cents) },
      }))}
      foot={[
        "Total",
        w.count(s.orders.length, "order"),
        "",
        w.usd(s.payout.coffeeCents),
        w.usd(s.payout.cents),
      ]}
    />
  );
}

/** Whatever is not the price of an order and its fees, each with the order it belongs to. */
function Others({ s }: { readonly s: Statement }) {
  return (
    <Stack gap={8}>
      <SmallTitle as="h2">On top, and taken off</SmallTitle>
      <Table
        caption="On top, and taken off"
        columns={[
          { name: "Date", width: "12%" },
          { name: "Order", width: "16%" },
          { name: "What" },
          { name: "Amount", right: true },
        ]}
        rows={s.others.map((o, i) => ({
          key: `${o.number}-${o.what}-${i}`,
          cells: [w.monthDay(o.on), o.number ?? "", OTHER_LINES[o.what], w.usd(o.cents)],
          phone: {
            title: OTHER_LINES[o.what],
            sub: [w.monthDay(o.on), o.number].filter(Boolean).join(", "),
            value: w.usd(o.cents),
          },
        }))}
        foot={["To your bank", "", "", w.usd(s.payout.cents)]}
      />
    </Stack>
  );
}
