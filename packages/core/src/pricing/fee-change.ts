import { addDays, type PlainDate } from "../shared/plain-date";
import { rateIn } from "./commission";
import type { Acquisition, FeePlan, OrderSeq } from "./types";

/** Between our letter and the first day of a higher fee or a new agreement (Web 5.27, 6.7, 10.13). */
export const NOTICE_DAYS = 30;

const WHO: readonly Acquisition[] = ["platform", "roastery"];
const WHICH: readonly OrderSeq[] = ["first", "repeat"];

/** One rate that goes up is enough, also when another one goes down. */
export function isDearer(now: FeePlan, next: FeePlan): boolean {
  return WHO.some((who) => WHICH.some((seq) => rateIn(next, who, seq) > rateIn(now, who, seq)));
}

/**
 * The first day on which a shop may be on the next plan. A cheaper one can start today. A dearer one
 * needs 30 days after our letter. Whoever gives notice before it starts (Web 9.6) keeps the old plan until
 * the last order. The rates of a plan that a shop has never change: a new rate is a new plan.
 */
export function firstDayOf(next: FeePlan, now: FeePlan, toldOn: PlainDate): PlainDate {
  return isDearer(now, next) ? addDays(toldOn, NOTICE_DAYS) : toldOn;
}
