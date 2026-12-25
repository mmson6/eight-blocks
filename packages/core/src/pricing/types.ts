/** Who brought this customer to this roastery. Set once per (customer, roastery). */
export type Acquisition = "platform" | "roastery";

/** The customer's first order at that roastery, or any later one. */
export type OrderSeq = "first" | "repeat";

/** One row of `fee_rule`. `any` matches both first and repeat orders. */
export interface FeeRule {
  readonly id: string;
  readonly acquisition: Acquisition;
  readonly orderSeq: OrderSeq | "any";
  readonly rateBps: number;
}

/** One row of `fee_plan` with its rules. */
export interface FeePlan {
  readonly id: string;
  /** "standard", and "standard-2" for the version after it. */
  readonly code: string;
  /** "standard" stays "standard". The rates of a version never change: a new rate is a new version with a first day. */
  readonly family: string;
  /** From this moment it takes the place of the version before. null: it was there from the beginning. */
  readonly startsAt: Date | null;
  readonly rules: readonly FeeRule[];
}

/** One row of `roastery_fee_assignment`. `endsAt` null means open-ended. */
export interface FeeAssignment {
  readonly feePlanId: string;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}

/** Everything `commissionFor` needs for one roastery, loaded in one go. */
export interface PricingData {
  readonly plans: readonly FeePlan[];
  readonly assignments: readonly FeeAssignment[];
  /** The shop has given notice, or we have, and it still counts. null: it stays. */
  readonly noticeGivenAt: Date | null;
}

/** The answer: which plan and rule applied, and the rate. Copied onto the order as `fee_snapshot`. */
export interface FeeQuote {
  readonly planId: string;
  readonly planCode: string;
  readonly ruleId: string;
  readonly acquisition: Acquisition;
  readonly orderSeq: OrderSeq;
  readonly rateBps: number;
}

/** A roastery with no current assignment is on the plan with this name (see 0001_init.sql). */
export const DEFAULT_FEE_PLAN_CODE = "standard";

export class PricingConfigError extends Error {
  override readonly name = "PricingConfigError";
}
