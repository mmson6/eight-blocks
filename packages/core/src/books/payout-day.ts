import { type FilesEvery, type Period, periodOf } from "../shared/period";
import { addDays, mondayOf, type PlainDate, weekday } from "../shared/plain-date";

/**
 * Money is at the bank on a Friday, for everything that was handed over or scanned from Monday to Sunday of the week
 * before (docs/JOBS_AND_MESSAGES.md, "Payouts"). A bag of Wednesday, April 28 is paid on Friday, May 7.
 */
export const payoutDay = (releasedOn: PlainDate): PlainDate => addDays(mondayOf(releasedOn), 7 + 4);

/** Banks take up to two working days. What should be there on Friday leaves on Wednesday morning. */
export const LEAVES_BEFORE = 2;
/** Not before 6:00 am, so a hand-over that somebody corrects on Tuesday evening is right in it. */
export const LEAVES_AT = 6 * 60;

export interface PaidPeriod extends Period {
  readonly arrives: PlainDate;
}

/** The week that is paid in this one: Monday to Sunday before. */
export function weekPaidIn(today: PlainDate): PaidPeriod {
  const monday = mondayOf(today);
  return { from: addDays(monday, -7), until: addDays(monday, -1), arrives: addDays(monday, 4) };
}

/** It is time to send the money that should arrive on this day. */
export const leavesNow = (arrives: PlainDate, now: { readonly day: PlainDate; readonly minutes: number }) => {
  const leaves = addDays(arrives, -LEAVES_BEFORE);
  return now.day > leaves || (now.day === leaves && now.minutes >= LEAVES_AT);
};

/**
 * Whoever stops selling here gets the last payout two weeks later than usual: until then a customer can report a
 * mistake (Web 9.6, docs/FLOWS.md, "When a shop leaves"). `reportDays` is `market.report_days`.
 */
export const lastPayoutDay = (lastReleasedOn: PlainDate, reportDays: number): PlainDate =>
  addDays(payoutDay(lastReleasedOn), Math.ceil(reportDays / 7) * 7);

/** The tax period that this day is in, and the Friday on which its tax comes. */
export function taxPeriodOf(every: FilesEvery, day: PlainDate): PaidPeriod {
  const period = periodOf(every, day);
  return { ...period, arrives: taxPayoutDay(period.until) };
}

/** The tax period that ended last, for a shop that files this often. */
export const lastTaxPeriod = (every: FilesEvery, today: PlainDate): PaidPeriod =>
  taxPeriodOf(every, addDays(taxPeriodOf(every, today).from, -1));

/** The second Friday after the period: always before the 20th, when the return is due. */
export function taxPayoutDay(periodEnd: PlainDate): PlainDate {
  const first = addDays(periodEnd, 1);
  return addDays(first, ((5 - weekday(first) + 7) % 7) + 7);
}
