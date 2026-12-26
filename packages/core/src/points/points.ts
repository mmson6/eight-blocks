import { type Cents, cents } from "../shared/money";

// Points (docs/PRODUCT.md, "Points", and docs/FLOWS.md, part 3). We pay them, not the shop: it gets its price as always. The
// rates are a row in `points_policy`, and an order keeps the numbers of its day.

export interface PointsPolicy {
  /** For each whole dollar of coffee. */
  readonly perDollar: number;
  /** So many points take a dollar off. Only numbers that make one point worth whole cents: see `POINTS_FOR_A_DOLLAR`. */
  readonly forADollar: number;
  /** They end after so many months without an order. */
  readonly months: number;
  /** Also on orders where we earn nothing: a shop's own customers. */
  readonly alsoWithoutFee: boolean;
  /** Also on an order that had our discount for a first one. */
  readonly alsoWithDiscount: boolean;
  /** For each of the two when somebody brings a friend (Web 12.10). 0: nobody can. */
  readonly forAFriend: number;
}

/** One point is worth 1, 2, 4, 5 or 10 cents. With any other number somebody would lose half a cent somewhere. */
export const POINTS_FOR_A_DOLLAR = [100, 50, 25, 20, 10] as const;

/** A card cannot pay less than this (Stripe's smallest charge), so points never pay a coffee to the last cent. */
export const LEAST_ON_THE_CARD = cents(50);

/** 184P are $3.68. */
export const worthOf = (points: number, policy: Pick<PointsPolicy, "forADollar">): Cents =>
  cents(Math.round((points * 100) / policy.forADollar));

export interface PaidWithPoints {
  readonly points: number;
  readonly cents: Cents;
}

/**
 * Points for one payment, shared by its orders. `coffees`: what each order still costs after our discount. Points pay for
 * coffee only, never for postage or tax.
 */
export function payWithPoints(
  balance: number,
  coffees: readonly Cents[],
  policy: Pick<PointsPolicy, "forADollar">,
): PaidWithPoints[] {
  const each = worthOf(1, policy);
  const all = coffees.reduce<number>((n, c) => n + c, 0);
  const most = Math.max(0, Math.floor((all - LEAST_ON_THE_CARD) / each));
  const points = Math.min(Math.max(0, balance), most);
  const parts = coffees.map((c) => (all === 0 ? 0 : Math.floor((points * c) / all)));
  // What rounding down left goes one by one to the orders with the most room.
  for (let left = points - parts.reduce((n, p) => n + p, 0); left > 0; left--) {
    const room = coffees.map((c, i) => c - (parts[i] ?? 0) * each);
    const i = room.indexOf(Math.max(...room));
    parts[i] = (parts[i] ?? 0) + 1;
  }
  return parts.map((p) => ({ points: p, cents: worthOf(p, policy) }));
}

export interface EarnsPoints {
  /** What the customer pays for the coffee: after our discount and after points. */
  readonly paid: Cents;
  readonly commissionBps: number;
  readonly hadDiscount: boolean;
}
/**
 * What each order of a payment brings: a point for each whole dollar of all of them together. Counted on the running total, so
 * $19.40 and $41.90 are 61 points and not 60.
 */
export function pointsEarned(orders: readonly EarnsPoints[], policy: PointsPolicy): number[] {
  let paid = 0;
  let given = 0;
  return orders.map((o) => {
    const counts =
      (policy.alsoWithoutFee || o.commissionBps > 0) && (policy.alsoWithDiscount || !o.hadDiscount);
    if (!counts) return 0;
    paid += o.paid;
    const upTo = Math.floor(paid / 100) * policy.perDollar;
    const points = upTo - given;
    given = upTo;
    return points;
  });
}

/**
 * The points that belong to the bags of a refund. On the running total, so an order that goes back bag by bag gives back
 * exactly its points.
 */
export function pointsOfPart(
  points: number,
  o: { readonly coffee: Cents; readonly before: Cents; readonly all: Cents },
): number {
  if (o.all <= 0) return 0;
  const upTo = (part: number): number => Math.floor((points * Math.min(part, o.all)) / o.all + 0.5);
  return upTo(o.before + o.coffee) - upTo(o.before);
}

/** The last day of somebody's points: so many months after their last order. An order before then starts it again. */
export function pointsEndOn(lastOrder: Date, policy: Pick<PointsPolicy, "months">): Date {
  const end = new Date(lastOrder);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + policy.months);
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, lastDay));
  return end;
}
/** We write so many days before. */
export const POINTS_WARN_DAYS = 30;

/** Worse for somebody who has some: they hear it 30 days before (docs/FLOWS.md, part 7). Better counts at once. */
export function takesPointsAway(now: PointsPolicy, next: PointsPolicy): boolean {
  return next.forADollar > now.forADollar || next.months < now.months;
}
