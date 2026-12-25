import { type Cents, cents } from "../shared/money";

export interface Postage {
  /** `orders.shipping_cents`. */
  readonly customerPays: Cents;
  /** The label costs more than that. Ours, not the shop's (account `postage_difference`). */
  readonly weAdd: Cents;
}

/**
 * Before anybody has typed an address, a page shows what a box costs to the middle of the market
 * (`shipping_estimate`). With the address the label service names the exact price. The customer pays the
 * lower of the two, so nothing goes up on the last page. Neither the shop nor we earn on postage.
 */
export function postageFor(shown: Cents, label: Cents): Postage {
  if (shown <= 0 || label <= 0) throw new RangeError("Postage is more than zero");
  const customerPays = cents(Math.min(shown, label));
  return { customerPays, weAdd: cents(label - customerPays) };
}
