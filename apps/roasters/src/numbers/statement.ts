import type { AnswerOf, getStatement } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

export type Statement = AnswerOf<typeof getStatement>;

const minus = (cents: number): string => (cents === 0 ? w.usd(0) : `−${w.usd(Math.abs(cents))}`);
const signed = (cents: number): string => (cents < 0 ? minus(cents) : w.usd(cents));
/** The lines from the price of the coffee down to what the bank gets. Points and discounts are ours to pay, so they take nothing off. */
export function sumsOf(
  s: Statement,
): readonly { readonly name: string; readonly amount: string; readonly strong?: boolean }[] {
  const p = s.payout;
  if (s.kind === "sales_tax")
    return [{ name: "Sales tax that we had set aside", amount: w.usd(p.cents), strong: true }];
  const kinds = [...new Set(s.others.map((o) => o.what))];
  const lines: { name: string; cents: number }[] = [
    { name: w.count(p.orders, "order"), cents: p.coffeeCents },
    { name: "Eight Blocks", cents: -p.commissionCents },
    { name: "Cards", cents: -p.cardFeesCents },
    ...kinds.map((what) => {
      const some = s.others.filter((o) => o.what === what);
      return {
        name: `${w.PAYOUT_LINES[what]}${some.length > 1 ? ` (${some.length})` : ""}`,
        cents: some.reduce((n, o) => n + o.cents, 0),
      };
    }),
  ];
  // Whatever is left, so that the last line is always the sum of the others.
  const rest = p.cents - lines.reduce((n, l) => n + l.cents, 0);
  return [
    ...lines.map((l) => ({ name: l.name, amount: signed(l.cents) })),
    ...(rest !== 0 ? [{ name: "Other corrections", amount: signed(rest) }] : []),
    { name: "To your bank", amount: signed(p.cents), strong: true },
  ];
}
