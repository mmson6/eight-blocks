import type { Bag, CheckoutOrder } from "@eightblocks/contracts";
import { Sums } from "@eightblocks/phone/kit/rows";
import * as w from "@eightblocks/words";

interface Part {
  readonly shop: string;
  readonly coffeeCents: number;
  readonly discountCents: number;
  readonly points: number;
  readonly pointsCents: number;
  readonly shippingCents: number;
  readonly taxCents: number;
}
const sum = (parts: readonly Part[], of: (p: Part) => number): number => parts.reduce((n, p) => n + of(p), 0);
const less = (cents: number): string => `−${w.usd(cents)}`;

export const partsOf = (bag: Bag): readonly Part[] =>
  bag.shops.flatMap((s) => s.orders.map((o) => ({ ...o, shop: s.shop.name })));
export const partsPaid = (orders: readonly CheckoutOrder[]): readonly Part[] =>
  orders.map((o) => ({ ...o, shop: o.shop.name }));

/** Coffee, what comes off, the postage, the tax and the sum. A line with nothing in it stays away. */
export function BagSums({
  parts,
  totalCents,
  name,
  withTax = true,
}: {
  readonly parts: readonly Part[];
  readonly totalCents: number;
  readonly name: string;
  /** In the bag nobody knows yet where it goes. */
  readonly withTax?: boolean;
}) {
  const off = parts.filter((p) => p.discountCents > 0);
  const points = sum(parts, (p) => p.points);
  const shipping = sum(parts, (p) => p.shippingCents);
  const tax = sum(parts, (p) => p.taxCents);
  return (
    <Sums
      lines={[
        { name: "Coffee", amount: w.usd(sum(parts, (p) => p.coffeeCents)) },
        ...off.map((p) => ({
          name: `First order at ${w.shortShop(p.shop)}`,
          amount: less(p.discountCents),
          tone: "link" as const,
        })),
        ...(shipping > 0 ? [{ name: "Shipping", amount: w.usd(shipping) }] : []),
        ...(points > 0
          ? [
              {
                name: w.count(points, "point"),
                amount: less(sum(parts, (p) => p.pointsCents)),
                tone: "link" as const,
              },
            ]
          : []),
        ...(withTax ? [{ name: "Sales tax", amount: w.usd(tax) }] : []),
        { name, amount: w.usd(totalCents), strong: true },
      ]}
    />
  );
}
