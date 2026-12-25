import { addDays, type PlainDate, weekday } from "../shared/plain-date";

/**
 * Money leaves on a Friday, for everything that was handed over or scanned from Monday to Sunday of the week before
 * (docs/JOBS_AND_MESSAGES.md, "Payouts"). A bag of Wednesday, April 28 is paid on Friday, May 7.
 */
export function payoutDay(releasedOn: PlainDate): PlainDate {
  const sinceMonday = (weekday(releasedOn) + 6) % 7;
  const nextMonday = addDays(releasedOn, 7 - sinceMonday);
  return addDays(nextMonday, 4);
}
