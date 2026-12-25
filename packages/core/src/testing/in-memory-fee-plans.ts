import type { FeePlanReader } from "../ports/fee-plan-reader";
import type { Acquisition, FeeAssignment, FeePlan, OrderSeq, PricingData } from "../pricing/types";

type RuleSeed = readonly [Acquisition, OrderSeq | "any", number];

/** Fake for FeePlanReader. Tests seed the plans they need; nothing is built in. */
export class InMemoryFeePlans implements FeePlanReader {
  private readonly plans: FeePlan[] = [];
  private readonly assignments = new Map<string, FeeAssignment[]>();
  /** Shops that leave, and when they said so. */
  readonly notices = new Map<string, Date>();

  /** `after`: another version of this plan, from a day on. */
  addPlan(
    code: string,
    rules: readonly RuleSeed[],
    after?: { readonly family: string; readonly startsAt: string },
  ): FeePlan {
    const plan: FeePlan = {
      id: `plan_${code}`,
      code,
      family: after?.family ?? code,
      startsAt: after ? new Date(after.startsAt) : null,
      rules: rules.map(([acquisition, orderSeq, rateBps]) => ({
        id: `rule_${code}_${acquisition}_${orderSeq}`,
        acquisition,
        orderSeq,
        rateBps,
      })),
    };
    this.plans.push(plan);
    return plan;
  }

  assign(roasteryId: string, planCode: string, startsAt: string, endsAt: string | null = null) {
    const plan = this.plans.find((p) => p.code === planCode);
    if (!plan) throw new Error(`Seed the plan "${planCode}" before assigning it`);
    const list = this.assignments.get(roasteryId) ?? [];
    list.push({
      feePlanId: plan.id,
      startsAt: new Date(startsAt),
      endsAt: endsAt === null ? null : new Date(endsAt),
    });
    this.assignments.set(roasteryId, list);
  }

  async loadPricingData(roasteryId: string): Promise<PricingData> {
    return {
      plans: [...this.plans],
      assignments: [...(this.assignments.get(roasteryId) ?? [])],
      noticeGivenAt: this.notices.get(roasteryId) ?? null,
    };
  }
}

/**
 * The three plans exactly as db/migrations/0001_init.sql seeds them.
 * Kept here so tests read like the real system. If the seed rows change, change these too;
 * the adapter integration test compares the two.
 */
export function seedLaunchFeePlans(target: InMemoryFeePlans = new InMemoryFeePlans()) {
  target.addPlan("standard", [
    ["platform", "first", 2500],
    ["platform", "repeat", 1000],
    ["roastery", "any", 0],
  ]);
  target.addPlan("partner", [
    ["platform", "first", 2000],
    ["platform", "repeat", 1000],
    ["roastery", "any", 0],
  ]);
  target.addPlan("friend_trial", [
    ["platform", "first", 0],
    ["platform", "repeat", 0],
    ["roastery", "any", 0],
  ]);
  return target;
}
