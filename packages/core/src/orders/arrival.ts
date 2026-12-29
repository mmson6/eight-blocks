import { addDays, type PlainDate, weekday } from "../shared/plain-date";

// "Arrives Apr 19 to 20" stands on the coffee page, in the bag, in the receipt and on the order. It is
// worked out here once, and the order keeps what was promised (`orders.arrives_from`, `arrives_until`).

/** How long the carrier takes, in days on which mail is delivered (`shipping_estimate`). */
export interface MailDays {
  readonly min: number;
  readonly max: number;
}

export interface Arrival {
  readonly from: PlainDate;
  readonly until: PlainDate;
}

/** Monday to Saturday, and not on a holiday of the carrier (`carrier_holiday`). */
const isMailDay = (day: PlainDate, holidays: readonly PlainDate[]): boolean =>
  weekday(day) !== 0 && !holidays.includes(day);

function mailDaysAfter(day: PlainDate, count: number, holidays: readonly PlainDate[]): PlainDate {
  let on = day;
  for (let left = count; left > 0; ) {
    on = addDays(on, 1);
    if (isMailDay(on, holidays)) left -= 1;
  }
  return on;
}

/** Until this hour a box still leaves on the same day, as long as nobody has said when the mail comes. */
const USUAL_LAST_MAIL = 17 * 60;
/**
 * The day on which the mail takes a box that gets its label now. That day stands on the label: with the day on which it was bought, a label from
 * the evening would be a day old before anybody sees it.
 */
export function mailTakesIt(
  now: { readonly day: PlainDate; readonly minutes: number },
  comesAt: number | null,
  holidays: readonly PlainDate[],
): PlainDate {
  if (isMailDay(now.day, holidays) && now.minutes < (comesAt ?? USUAL_LAST_MAIL)) return now.day;
  return mailDaysAfter(now.day, 1, holidays);
}

/** From the day the box leaves the shop. The day itself does not count. */
export function arrival(leavesOn: PlainDate, days: MailDays, holidays: readonly PlainDate[] = []): Arrival {
  if (!Number.isInteger(days.min) || !Number.isInteger(days.max) || days.min < 1 || days.max < days.min) {
    throw new RangeError(`Mail takes at least one day, got ${days.min} to ${days.max}`);
  }
  return {
    from: mailDaysAfter(leavesOn, days.min, holidays),
    until: mailDaysAfter(leavesOn, days.max, holidays),
  };
}

/**
 * The day on which the customer may choose: a new bag, the money, or wait (Web 3.37). Counted from the
 * last day we had promised, whatever the carrier says later. `lateDays` is `market.parcel_late_days`.
 */
export const mayChooseFrom = (promised: Arrival, lateDays: number): PlainDate =>
  addDays(promised.until, lateDays);
