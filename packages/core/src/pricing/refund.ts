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

/** What earlier refunds of this order gave back, added up from their rows. */
export interface GivenBefore {
  /** At list price. */
  readonly coffee: Cents;
  readonly ours: Cents;
  readonly tax: Cents;
  readonly postage: Cents;
  /** Of that, the coffee whose sale was undone, and what came back to the shop for it. */
  readonly undone: { readonly coffee: Cents; readonly commission: Cents; readonly cardFee: Cents };
}
const nothing = cents(0);
export const NOTHING_BEFORE: GivenBefore = {
  coffee: nothing,
  ours: nothing,
  tax: nothing,
  postage: nothing,
  undone: { coffee: nothing, commission: nothing, cardFee: nothing },
};

/**
 * What the customer paid for these bags, tax included. The postage comes back too when nothing in
 * the box was good, and only once. Shares are worked out on the running total, less what has really gone back, so
 * several refunds of one order always add up to the cent. Also when its price has changed between two of them, because a
 * similar coffee costs more, or when three dollars of our own went back without a bag.
 */
export function refundFor(
  order: PaidOrder,
  coffee: Cents,
  options: { readonly postageToo: boolean; readonly before?: GivenBefore },
): RefundParts {
  const before = options.before ?? NOTHING_BEFORE;
  const share = shareOf(order.coffee, coffee, before.coffee);
  const ours = share(order.paidByUs, before.ours);
  const tax = share(order.tax, before.tax);
  const shipping = options.postageToo ? postageLeft(order, before.postage) : nothing;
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
export function feesBackFor(
  order: ShopFees,
  coffee: Cents,
  /** What we refunded ourselves is no matter of the shop: only sales that were undone count here. */
  { undone }: Pick<GivenBefore, "undone"> = NOTHING_BEFORE,
): FeesBack {
  const share = shareOf(order.coffee, coffee, undone.coffee);
  const commission = share(order.commission, undone.commission);
  const cardFee = share(order.cardFee, undone.cardFee);
  return { commission, cardFee, fromPayout: cents(coffee - commission - cardFee) };
}

/** The part of an amount that belongs to these bags: so much should have gone back by now, less what has. */
function shareOf(all: Cents, coffee: Cents, before: Cents): (whole: Cents, gone: Cents) => Cents {
  if (coffee <= 0 || before < 0 || before + coffee > all) {
    throw new RangeError("A refund is for bags of this order that were not refunded yet");
  }
  const upTo = (whole: Cents): number => Math.floor((2 * whole * (before + coffee) + all) / (2 * all));
  return (whole, gone) => cents(Math.max(0, upTo(whole) - gone));
}

/** A parcel became a pickup in time: the coffee stays sold, and only the postage goes back. */
export function postageBackFor(
  order: PaidOrder,
  { postage }: Pick<GivenBefore, "postage"> = NOTHING_BEFORE,
): RefundParts {
  const shipping = postageLeft(order, postage);
  return { coffee: nothing, ours: nothing, tax: nothing, shipping, amount: shipping };
}

function postageLeft(order: PaidOrder, before: Cents): Cents {
  if (before < 0 || before > order.shipping) {
    throw new RangeError("More postage went back than was paid");
  }
  return cents(order.shipping - before);
}
