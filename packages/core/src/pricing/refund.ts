import { type Cents, cents } from "../shared/money";

/** One order as it was paid. */
export interface PaidOrder {
  /** At list price. */
  readonly coffee: Cents;
  /** Our discount and points: we paid this part to the roastery. */
  readonly paidByUs: Cents;
  readonly tax: Cents;
  /** Postage in this payment. Postage paid later, for a box that goes out after all, is its own payment. */
  readonly shipping: Cents;
}

/** What one refund is made of. The columns of `refund` in the database. */
export interface RefundParts {
  readonly coffee: Cents;
  /** Comes back to us, not to the customer. */
  readonly ours: Cents;
  readonly tax: Cents;
  readonly shipping: Cents;
  /** What the customer gets. */
  readonly amount: Cents;
}

/**
 * What the customer paid for these bags, tax included. The postage comes back too when nothing in
 * the box was good, and only once. Shares are worked out on the running total, so several refunds of
 * one order always add up to the cent. `...Before` is what earlier refunds of this order gave back.
 */
export function refundFor(
  order: PaidOrder,
  coffee: Cents,
  options: { readonly postageToo: boolean; readonly coffeeBefore?: Cents; readonly postageBefore?: Cents },
): RefundParts {
  const share = shareOf(order.coffee, coffee, options.coffeeBefore);
  const ours = share(order.paidByUs);
  const tax = share(order.tax);
  const shipping = options.postageToo ? postageLeft(order, options.postageBefore) : cents(0);
  return { coffee, ours, tax, shipping, amount: cents(coffee - ours + tax + shipping) };
}

/** What the shop had paid on one order. */
export interface ShopFees {
  /** At list price. */
  readonly coffee: Cents;
  readonly commission: Cents;
  readonly cardFee: Cents;
}

export interface FeesBack {
  /** Our commission on these bags. */
  readonly commission: Cents;
  /** Stripe keeps it, so we carry it. */
  readonly cardFee: Cents;
  /** What the next payout is lower by: what the shop had got for these bags. */
  readonly fromPayout: Cents;
}

/**
 * The shop made a mistake and the sale is undone. It gives back what it got for these bags, not the
 * price on the shelf: a $22.00 bag that brought it $16.95 costs it $16.95.
 */
export function feesBackFor(order: ShopFees, coffee: Cents, coffeeBefore?: Cents): FeesBack {
  const share = shareOf(order.coffee, coffee, coffeeBefore);
  const commission = share(order.commission);
  const cardFee = share(order.cardFee);
  return { commission, cardFee, fromPayout: cents(coffee - commission - cardFee) };
}

/** The part of an amount that belongs to these bags. Worked out on the running total. */
function shareOf(all: Cents, coffee: Cents, before: Cents = cents(0)): (whole: Cents) => Cents {
  if (coffee <= 0 || before < 0 || before + coffee > all) {
    throw new RangeError("A refund is for bags of this order that were not refunded yet");
  }
  const upTo = (whole: Cents, part: number): number => Math.floor((2 * whole * part + all) / (2 * all));
  return (whole) => cents(upTo(whole, before + coffee) - upTo(whole, before));
}

/** A parcel became a pickup in time: the coffee stays sold, and only the postage goes back. */
export function postageBackFor(order: PaidOrder, postageBefore?: Cents): RefundParts {
  const shipping = postageLeft(order, postageBefore);
  return { coffee: cents(0), ours: cents(0), tax: cents(0), shipping, amount: shipping };
}

function postageLeft(order: PaidOrder, before: Cents = cents(0)): Cents {
  if (before < 0 || before > order.shipping) {
    throw new RangeError("More postage went back than was paid");
  }
  return cents(order.shipping - before);
}
