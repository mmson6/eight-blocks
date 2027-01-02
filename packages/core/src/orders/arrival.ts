import { atLocal } from "../shared/local-time";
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

/** The day itself, or the next one with mail. The boxes of a roast on Saturday cannot leave on Sunday. */
export function mailDayFrom(day: PlainDate, holidays: readonly PlainDate[] = []): PlainDate {
  let on = day;
  while (!isMailDay(on, holidays)) on = addDays(on, 1);
  return on;
}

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

/** By then the mail has scanned a box that left as planned: in the evening of its day, in the night, or early in the morning. */
export const scannedBy = (leavesOn: PlainDate, timeZone: string): Date =>
  atLocal(addDays(leavesOn, 1), 10 * 60, timeZone);

const IN_THE_SHOP: readonly string[] = ["placed", "scheduled", "roasted", "ready"];
/**
 * What may still be said of a box. Once it should have left and still stands in the shop, the days that we had named are over, and nobody knows
 * the new ones.
 */
export function stillArrives(
  o: {
    readonly status: string;
    readonly leavesOn: PlainDate | null;
    readonly arrives: Arrival | null;
    /** The day on which the last bag for it was roasted. null: not yet, or it stood there before. */
    readonly roastedOn: PlainDate | null;
  },
  timeZone: string,
  now: Date,
): Arrival | null {
  if (!o.leavesOn || !IN_THE_SHOP.includes(o.status)) return o.arrives;
  const isMissed =
    now >= scannedBy(o.leavesOn, timeZone) || (o.roastedOn !== null && o.roastedOn > o.leavesOn);
  return isMissed ? null : o.arrives;
}
/** The shop gave it to the mail on a later day than planned. Then it is not the mail that is late. */
export const leftLate = (leavesOn: PlainDate | null, scannedAt: Date | null, timeZone: string): boolean =>
  leavesOn !== null && scannedAt !== null && scannedAt >= scannedBy(leavesOn, timeZone);

/**
 * The day on which the customer may choose: a new bag, the money, or wait (Web 3.37). Counted from the
 * last day we had promised, whatever the carrier says later. `lateDays` is `market.parcel_late_days`.
 */
export const mayChooseFrom = (promised: Arrival, lateDays: number): PlainDate =>
  addDays(promised.until, lateDays);
