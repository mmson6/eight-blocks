import { NOTICE_DAYS } from "../shared/limits";
import { addDays, type PlainDate } from "../shared/plain-date";
import { isDearer, planOn, versionOn } from "./commission";
import type { FeePlan, PricingData } from "./types";

export { isDearer };

/**
 * The first day on which a shop may be on the next plan. A cheaper one can start today. A dearer one
 * needs 30 days after our letter. Whoever gives notice before it starts (Web 9.6) keeps the old plan until
 * the last order (`commissionFor`). The rates of a plan that a shop has never change: a new rate is a new plan.
 */
export function firstDayOf(next: FeePlan, now: FeePlan, toldOn: PlainDate): PlainDate {
  return isDearer(now, next) ? addDays(toldOn, NOTICE_DAYS) : toldOn;
}

/**
 * The same for one shop. What it has been told is every plan until its last day, also one that has not begun. So another
 * plan needs the 30 days if from its first day on anything ever costs more than that: a trial that gets shorter does, too.
 */
export function firstDayForPlan(
  told: PricingData,
  next: { readonly family: string; readonly from: Date; readonly until: Date | null },
  toldOn: PlainDate,
): PlainDate {
  const { family, from, until } = next;
  const stays = { ...told, assignments: told.assignments.filter((a) => a.startsAt < from) };
  const planThen = (at: Date) =>
    until && at >= until ? planOn(stays, at) : versionOn(told.plans, family, at);
  const moments = [
    from,
    until,
    ...told.assignments.flatMap((a) => [a.startsAt, a.endsAt]),
    ...told.plans.map((p) => p.startsAt),
  ].filter((m) => m !== null && m >= from);
  const costsMore = moments.some((m) => m && isDearer(planOn(told, m), planThen(m)));
  return costsMore ? addDays(toldOn, NOTICE_DAYS) : toldOn;
}
