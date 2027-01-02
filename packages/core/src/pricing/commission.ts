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
 *    that started last wins. If none, use the default plan. Of that plan the version of the
 *    day counts. Whoever has given notice keeps the plan of that day until the last order,
 *    unless the new one is cheaper.
 * 2. In that plan, prefer the rule that names the exact order sequence; fall back to `any`.
 */
export function commissionFor(data: PricingData, input: CommissionInput): FeeQuote {
  const plan = planFor(data, input.at);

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

const WHO: readonly Acquisition[] = ["platform", "roastery"];
const WHICH: readonly OrderSeq[] = ["first", "repeat"];

/** One rate that goes up is enough, also when another one goes down. */
export function isDearer(now: FeePlan, next: FeePlan): boolean {
  return WHO.some((who) => WHICH.some((seq) => rateIn(next, who, seq) > rateIn(now, who, seq)));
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

function planFor(data: PricingData, at: Date): FeePlan {
  const now = planOn(data, at);
  if (data.noticeGivenAt === null || data.noticeGivenAt >= at) return now;
  const then = planOn(data, data.noticeGivenAt);
  return isDearer(then, now) ? then : now;
}

/**
 * What a shop pays from this moment on, and the first change after it that anybody knows of today. A plan can end, another one can begin, or the
 * same one gets other rates. For whoever has given notice a higher fee never comes.
 */
export function feesFrom(
  data: PricingData,
  at: Date,
): { readonly now: FeePlan; readonly next: { readonly from: Date; readonly plan: FeePlan } | null } {
  const now = planFor(data, at);
  const moments = [
    ...data.assignments.flatMap((a) => [a.startsAt, a.endsAt]),
    ...data.plans.map((p) => p.startsAt),
  ]
    .filter((m) => m !== null && m > at)
    .sort((a, b) => Number(a) - Number(b));
  for (const from of moments) {
    if (!from) continue;
    const plan = planFor(data, from);
    if (isDearer(now, plan) || isDearer(plan, now)) return { now, next: { from, plan } };
  }
  return { now, next: null };
}

/** What was agreed for a moment, with its end. undefined: nothing of its own, so the usual plan counts. */
export const assignmentOn = (data: PricingData, at: Date): FeeAssignment | undefined =>
  data.assignments
    .filter((a) => covers(a, at))
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0];

/** The plan that was agreed for a moment, whether the shop stays or not. */
export function planOn(data: PricingData, at: Date): FeePlan {
  const current = assignmentOn(data, at);
  if (!current) return versionOn(data.plans, DEFAULT_FEE_PLAN_CODE, at);
  const plan = data.plans.find((p) => p.id === current.feePlanId);
  if (!plan) {
    throw new PricingConfigError(`Assignment points at unknown fee plan ${current.feePlanId}`);
  }
  return versionOn(data.plans, plan.family, at);
}

const byFirstDay = (plans: readonly FeePlan[], family: string): FeePlan[] =>
  plans
    .filter((p) => p.family === family)
    .sort((a, b) => (a.startsAt?.getTime() ?? 0) - (b.startsAt?.getTime() ?? 0));

/** What counts under this name at a moment. */
export function versionOn(plans: readonly FeePlan[], family: string, at: Date): FeePlan {
  const plan = byFirstDay(plans, family)
    .filter((p) => p.startsAt === null || p.startsAt <= at)
    .at(-1);
  if (!plan) throw new PricingConfigError(`Fee plan "${family}" is missing`);
  return plan;
}

/** The newest version, also one that begins later. Whoever signs today reads what will count. */
export function newestOf(plans: readonly FeePlan[], family: string): FeePlan {
  const plan = byFirstDay(plans, family).at(-1);
  if (!plan) throw new PricingConfigError(`Fee plan "${family}" is missing`);
  return plan;
}

/** Start is inclusive, end is exclusive. */
function covers(a: FeeAssignment, at: Date): boolean {
  const t = at.getTime();
  return a.startsAt.getTime() <= t && (a.endsAt === null || t < a.endsAt.getTime());
}
