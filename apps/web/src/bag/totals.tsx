import { Money, type MoneyRow } from "@eightblocks/ui";
import * as w from "@eightblocks/words";

interface Part {
  readonly shop: { readonly id: string; readonly name: string };
  readonly get: "pickup" | "shipping";
  readonly coffeeCents: number;
  readonly discountCents: number;
  readonly points: number;
  readonly pointsCents: number;
  readonly shippingCents: number;
  readonly taxCents: number;
}

/** The same lines in the bag, at the checkout, in the receipt and on the order. They always add up. */
export function Totals({
  orders,
  total,
  label,
  taxLater,
}: {
  readonly orders: readonly Part[];
  readonly total: number;
  readonly label: string;
  /** Before the address and the name are known the tax is not shown yet. */
  readonly taxLater?: boolean;
}) {
  const sum = (pick: (o: Part) => number, of = orders) => of.reduce((n, o) => n + pick(o), 0);
  const boxes = orders.filter((o) => o.get === "shipping");
  const pickups = [...new Set(orders.filter((o) => o.get === "pickup").map((o) => o.shop.name))];
  const rows: MoneyRow[] = [
    { label: "Coffee", value: w.usd(sum((o) => o.coffeeCents)) },
    ...orders
      .filter((o) => o.discountCents > 0)
      .map(
        (o): MoneyRow => ({
          label: `First order at ${o.shop.name}`,
          value: w.usd(-o.discountCents),
          kind: "ours",
        }),
      ),
    ...(sum((o) => o.points) > 0
      ? [
          {
            label: `Points, ${w.points(sum((o) => o.points))}`,
            value: w.usd(-sum((o) => o.pointsCents)),
            kind: "ours" as const,
          },
        ]
      : []),
    ...boxes.map(
      (o): MoneyRow => ({
        label: `Shipping from ${w.shortShop(o.shop.name)}`,
        value: o.shippingCents === 0 ? "Free" : w.usd(o.shippingCents),
      }),
    ),
    ...pickups.map((name): MoneyRow => ({ label: `Pickup at ${w.shortShop(name)}`, value: w.usd(0) })),
    {
      label: "Sales tax",
      value: taxLater ? <span className="t--muted">Added at payment</span> : w.usd(sum((o) => o.taxCents)),
    },
    { label, value: w.usd(total), kind: "total" },
  ];
  return <Money rows={rows} />;
}
