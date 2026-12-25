import { addDays, type PlainDate } from "../shared/plain-date";
import { isDearer } from "./commission";
import type { FeePlan } from "./types";

export { isDearer };

/** Between our letter and the first day of a higher fee or a new agreement (Web 5.27, 6.7, 10.13). */
export const NOTICE_DAYS = 30;

/**
 * The first day on which a shop may be on the next plan. A cheaper one can start today. A dearer one
 * needs 30 days after our letter. Whoever gives notice before it starts (Web 9.6) keeps the old plan until
 * the last order (`commissionFor`). The rates of a plan that a shop has never change: a new rate is a new plan.
 */
export function firstDayOf(next: FeePlan, now: FeePlan, toldOn: PlainDate): PlainDate {
  return isDearer(now, next) ? addDays(toldOn, NOTICE_DAYS) : toldOn;
}
