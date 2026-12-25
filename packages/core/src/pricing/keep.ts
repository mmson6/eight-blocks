import { applyRate, assertBps, type Cents, cents } from "../shared/money";
import { type CardRate, cardFees } from "./card-fee";

export interface Kept {
  readonly commission: Cents;
  readonly cardFee: Cents;
  /** What goes to the shop's bank. */
  readonly kept: Cents;
}

/** What a shop has from one order: the price, less our commission, less what the card company takes (Web 6.1). */
export function keptOf(price: Cents, rateBps: number, card: CardRate): Kept {
  const commission = applyRate(price, rateBps);
  const [cardFee = cents(0)] = cardFees(card, [price]);
  return { commission, cardFee, kept: cents(price - commission - cardFee) };
}

/** Who sent the customer decides what an order costs a shop. */
export interface BroughtRates {
  readonly own: number;
  readonly first: number;
  readonly repeat: number;
}

/**
 * Of the orders by people we bring, three in ten are the first one with this shop. It is an assumption and not a
 * promise, so the page says it beside the numbers (Web 6.2).
 */
export const FIRST_OF_BROUGHT_BPS = 3000;

/** "What would you keep?": one month here, with the shop's own numbers. */
export function monthHere(
  o: { readonly price: Cents; readonly orders: number; readonly ownBps: number },
  rates: BroughtRates,
  card: CardRate,
) {
  assertBps(o.ownBps);
  if (!Number.isInteger(o.orders) || o.orders < 0)
    throw new RangeError("Orders are counted in whole numbers");
  const each = {
    own: keptOf(o.price, rates.own, card),
    repeat: keptOf(o.price, rates.repeat, card),
    first: keptOf(o.price, rates.first, card),
  };
  const own = Math.round((o.orders * o.ownBps) / 10_000);
  const first = Math.round(((o.orders - own) * FIRST_OF_BROUGHT_BPS) / 10_000);
  const orders = { own, first, repeat: o.orders - own - first };
  const sum = (part: keyof Kept) =>
    cents(each.own[part] * orders.own + each.repeat[part] * orders.repeat + each.first[part] * orders.first);
  const sales = cents(o.price * o.orders);
  const commission = sum("commission");
  return {
    each,
    orders,
    sales,
    commission,
    /** "That is, of your sales" */
    commissionBps: sales === 0 ? 0 : Math.round((commission * 10_000) / sales),
    cardFees: sum("cardFee"),
    toBank: sum("kept"),
  };
}
