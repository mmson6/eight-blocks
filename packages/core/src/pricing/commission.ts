import { applyRate, type Cents } from "../shared/money";
import {
  type Acquisition,
  DEFAULT_FEE_PLAN_CODE,
  type FeeAssignment,
  type FeePlan,
  type FeeQuote,
  type FeeRule,
  type OrderSeq,
  PricingConfigError,
  type PricingData,
} from "./types";

export interface CommissionInput {
  readonly acquisition: Acquisition;
  readonly orderSeq: OrderSeq;
  /** The moment the order is placed. Decides which plan assignment is current. */
  readonly at: Date;
}

/**
 * Which commission rate applies to an order. Pure: no I/O, no clock, no rates in code.
 * The admin simulator and checkout call this same function.
 *
 * 1. Pick the roastery's plan assignment that covers `at`. If several overlap, the one
 *    that started last wins. If none, use the default plan.
 * 2. In that plan, prefer the rule that names the exact order sequence; fall back to `any`.
 */
export function commissionFor(data: PricingData, input: CommissionInput): FeeQuote {
  const plan = planAt(data, input.at);

  const rule = ruleIn(plan, input.acquisition, input.orderSeq);

  return {
    planId: plan.id,
    planCode: plan.code,
    ruleId: rule.id,
    acquisition: input.acquisition,
    orderSeq: input.orderSeq,
    rateBps: rule.rateBps,
  };
}

/** The rate of one plan, whoever has it. */
export function rateIn(plan: FeePlan, acquisition: Acquisition, orderSeq: OrderSeq): number {
  return ruleIn(plan, acquisition, orderSeq).rateBps;
}

function ruleIn(plan: FeePlan, acquisition: Acquisition, orderSeq: OrderSeq): FeeRule {
  const ours = plan.rules.filter((r) => r.acquisition === acquisition);
  const rule = ours.find((r) => r.orderSeq === orderSeq) ?? ours.find((r) => r.orderSeq === "any");
  if (!rule) {
    throw new PricingConfigError(`Fee plan "${plan.code}" has no rule for ${acquisition}/${orderSeq}`);
  }
  return rule;
}

/**
 * Commission in cents for a quote.
 *
 * The base is the item subtotal at list price: before the first-order discount, and without
 * shipping or tax (docs/PRODUCT.md, "What commission is charged on").
 */
export function commissionCents(quote: FeeQuote, itemSubtotal: Cents): Cents {
  return applyRate(itemSubtotal, quote.rateBps);
}

function planAt(data: PricingData, at: Date): FeePlan {
  const current = data.assignments
    .filter((a) => covers(a, at))
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0];

  if (current) {
    const plan = data.plans.find((p) => p.id === current.feePlanId);
    if (!plan) {
      throw new PricingConfigError(`Assignment points at unknown fee plan ${current.feePlanId}`);
    }
    return plan;
  }

  const fallback = data.plans.find((p) => p.code === DEFAULT_FEE_PLAN_CODE);
  if (!fallback) {
    throw new PricingConfigError(`Default fee plan "${DEFAULT_FEE_PLAN_CODE}" is missing`);
  }
  return fallback;
}

/** Start is inclusive, end is exclusive. */
function covers(a: FeeAssignment, at: Date): boolean {
  const t = at.getTime();
  return a.startsAt.getTime() <= t && (a.endsAt === null || t < a.endsAt.getTime());
}
