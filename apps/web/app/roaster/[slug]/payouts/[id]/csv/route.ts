import { getStatement } from "@eightblocks/contracts";
import { BROUGHT_BY, OTHER_LINES } from "../../../../../../src/money/money-words";
import { ask } from "../../../../../../src/server/api";
import { csvFile, fileFor, inDollars } from "../../../../../../src/server/csv";

/** One payout as a file: every order, whatever else came on top or was taken off, and the total (Web 9.2). */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  return fileFor(request, async () => {
    const s = await ask(getStatement, { params: { shop: slug, id } });
    const { payout: p } = s;
    const tax = s.kind === "sales_tax";
    return csvFile(`${slug}-${tax ? "sales-tax" : "payout"}-${p.from}-to-${p.until}`, [
      [
        "Date",
        "Order",
        "Customer",
        "Kind",
        "Coffee",
        "Price",
        "Commission",
        "Card fee",
        tax ? "Sales tax" : "You receive",
      ],
      ...s.orders.map((o) => [
        o.on,
        o.number,
        o.customer,
        BROUGHT_BY[o.kind],
        o.coffee,
        inDollars(o.coffeeCents),
        inDollars(-o.commissionCents),
        inDollars(-o.cardFeeCents),
        inDollars(o.cents),
      ]),
      ...s.others.map((o) => [
        o.on,
        o.number,
        null,
        OTHER_LINES[o.what],
        null,
        null,
        null,
        null,
        inDollars(o.cents),
      ]),
      [
        "Total",
        null,
        null,
        null,
        null,
        inDollars(p.coffeeCents),
        inDollars(-p.commissionCents),
        inDollars(-p.cardFeesCents),
        inDollars(p.cents),
      ],
    ]);
  });
}
