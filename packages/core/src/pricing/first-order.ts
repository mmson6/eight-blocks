import { applyRate, type Cents, cents } from "../shared/money";
import type { Acquisition, OrderSeq } from "./types";

/** One row of `promo_rule`: "$3.00 off the first order at each roaster". */
export interface DiscountRule {
  readonly id: string;
  readonly code: string;
  readonly amount: Cents | null;
  readonly percentBps: number | null;
  /** Only when we brought the customer. On a shop's own customers we earn nothing, so we give nothing. */
  readonly onlyOurCustomers: boolean;
  /** Never more than what we earn on this order. */
  readonly atMostOurFee: boolean;
}

/**
 * The discount on a first order, which we pay and not the roaster. `hadItBefore`: this account, email, card
 * or address has had one at this roaster (docs/PRODUCT.md, "First-order discount").
 */
export function firstOrderDiscount(
  rule: DiscountRule | null,
  order: {
    readonly coffee: Cents;
    readonly fee: Cents;
    readonly acquisition: Acquisition;
    readonly orderSeq: OrderSeq;
    readonly hadItBefore: boolean;
  },
): Cents {
  if (rule === null || order.orderSeq !== "first" || order.hadItBefore) return cents(0);
  if (rule.onlyOurCustomers && order.acquisition !== "platform") return cents(0);
  const wanted = rule.amount ?? applyRate(order.coffee, rule.percentBps ?? 0);
  const most = rule.atMostOurFee ? Math.min(order.coffee, order.fee) : order.coffee;
  return cents(Math.min(wanted, most));
}
