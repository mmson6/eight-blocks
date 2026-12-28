import type { Bag } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

/** Why a bank said no, in words that help (docs/WORDS.md, part 4). */
const DECLINED: Readonly<Record<string, string>> = {
  not_enough: "Your bank says there is not enough on this card.",
  ran_out: "This card has ended. Please use another one.",
  wrong_numbers: "The security code does not fit this card. Please type it again.",
  ask_the_bank: "Another card or a call to your bank usually fixes it.",
};
export const whyDeclined = (because: string, hasBag = true): string =>
  `${hasBag ? "You have not been charged, and your bag is still here" : "Nothing was charged"}. ${DECLINED[because] ?? DECLINED.ask_the_bank}`;

/** The total is higher than on the button. */
export function whyMore(before: Bag, now: Bag, knowsTheCard = false): string {
  for (const s of before.shops) {
    const off = (b: Bag) =>
      b.shops.find((x) => x.shop.id === s.shop.id)?.orders.reduce((n, o) => n + o.discountCents, 0) ?? 0;
    if (off(before) > off(now))
      return `${knowsTheCard ? "This card" : "This email or address"} has bought from ${w.shortShop(s.shop.name)} before, so the ${w.usd(off(before))} first-order discount does not apply.`;
  }
  for (const l of before.lines) {
    const other = now.lines.find((x) => x.variantId === l.variantId);
    if (other && other.priceCents > l.priceCents)
      return `The price of ${l.name} changed from ${w.usd(l.priceCents)} to ${w.usd(other.priceCents)}.`;
  }
  const shipping = (b: Bag) => b.shippingCents;
  if (shipping(now) > shipping(before))
    return `The exact postage is ${w.usd(shipping(now))}, not ${w.usd(shipping(before))}.`;
  if (now.taxCents > before.taxCents)
    return `Sales tax is ${w.usd(now.taxCents)}, not ${w.usd(before.taxCents)}.`;
  return "Something in your bag changed.";
}
