import { type Cents, cents } from "../shared/money";

/** A cost that comes back by itself: rent, wages, insurance. */
export interface RegularCost {
  readonly name: string;
  readonly amountCents: Cents;
  readonly every: "week" | "month" | "quarter" | "year";
}

const PER_YEAR = { week: 365 / 7, month: 12, quarter: 4, year: 1 } as const;

/** A regular cost for one day, in cents and parts of a cent. Round only what is shown. */
export const perDay = (cost: RegularCost): number => (cost.amountCents * PER_YEAR[cost.every]) / 365;

/** The part of regular costs that belongs to `days` days, so a week can be judged on its own. */
export function shopCostsFor(costs: readonly RegularCost[], days: number): Cents {
  return cents(Math.round(costs.reduce((sum, c) => sum + perDay(c), 0) * days));
}

export interface PeriodInput {
  readonly sales: readonly { readonly channel: string; readonly cents: Cents }[];
  readonly beans: Cents;
  readonly packaging: Cents;
  /** Card fees and commission together. */
  readonly fees: Cents;
  readonly postage: Cents;
  /** Beans and bags of coffee nobody paid for: tastings, gifts, a burnt batch, bags that got too old. */
  readonly notSold: Cents;
  /** What drinks and food left after milk, cups and pastries. Rent and wages carry them too. */
  readonly drinksLeft: Cents;
  readonly shopCosts: Cents;
  /** Paid once in this time: a repair, a market stand. See costs.ts. */
  readonly oneOffs: Cents;
}

export interface PeriodResult {
  readonly sales: Cents;
  /** Sales minus everything that grows with each bag. */
  readonly afterBags: Cents;
  /** What is left for the owner, before income tax. */
  readonly kept: Cents;
  readonly keptBps: number;
}

export function keptFor(input: PeriodInput): PeriodResult {
  const sales = cents(input.sales.reduce((sum, s) => sum + s.cents, 0));
  const afterBags = cents(sales - input.beans - input.packaging - input.fees - input.postage - input.notSold);
  const kept = cents(afterBags + input.drinksLeft - input.shopCosts - input.oneOffs);
  return { sales, afterBags, kept, keptBps: sales === 0 ? 0 : Math.round((kept / sales) * 10_000) };
}

/** How many average bags pay for the shop. Null when a bag leaves nothing, because no number would do. */
export function bagsToBreakEven(shopCosts: Cents, averageLeft: Cents): number | null {
  if (averageLeft <= 0) return null;
  return Math.ceil(shopCosts / averageLeft);
}

export interface PriceChange {
  /** Extra left from each bag that still sells. */
  readonly moreEach: Cents;
  /** Bags that must still sell to earn the same as before. Null when the new price leaves nothing. */
  readonly bagsNeeded: number | null;
  /** Bags one can lose (positive) or must gain (negative) without earning less. */
  readonly canLose: number | null;
}

/** "If I raise the price, how many customers can I lose before I am worse off?" */
export function priceChange(leftNow: Cents, leftThen: Cents, bagsNow: number): PriceChange {
  const moreEach = cents(leftThen - leftNow);
  if (leftThen <= 0) return { moreEach, bagsNeeded: null, canLose: null };
  // A bag that loses money today earns nothing worth keeping, so no bag is "needed".
  const bagsNeeded = Math.max(0, Math.ceil((bagsNow * leftNow) / leftThen));
  return { moreEach, bagsNeeded, canLose: bagsNow - bagsNeeded };
}
