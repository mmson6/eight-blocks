import { addDays, type PlainDate, weekday } from "../shared/plain-date";

/** When people can come: the weekdays with hours (Web 8.7), without the days off (8.10). */
export interface OpenDays {
  /** 0 is Sunday. */
  readonly weekdays: readonly number[];
  readonly daysOff: readonly PlainDate[];
}

const isOpen = (day: PlainDate, shop: OpenDays): boolean =>
  shop.weekdays.includes(weekday(day)) && !shop.daysOff.includes(day);

/** The day itself, or the next one on which the shop is open. Pickup never starts or ends on a closed day. */
export function nextOpenDay(day: PlainDate, shop: OpenDays): PlainDate {
  let on = day;
  for (let i = 0; i < 366; i++) {
    if (isOpen(on, shop)) return on;
    on = addDays(on, 1);
  }
  throw new RangeError("This shop has no open day, so it cannot offer pickup");
}

/**
 * The last day a bag waits (`orders.hold_until`): 7 days after it was ready (`market.pickup_hold_days`).
 * Days off do not count, and it ends on a day on which the shop is open. So even a shop that opens only on
 * Saturdays gives everybody two chances.
 */
export function holdUntil(readyOn: PlainDate, holdDays: number, shop: OpenDays): PlainDate {
  let on = readyOn;
  for (let left = holdDays; left > 0; ) {
    on = addDays(on, 1);
    if (!shop.daysOff.includes(on)) left -= 1;
  }
  return nextOpenDay(on, shop);
}

/** The shop was closed, or the bag was not ready: so many more days on which it is open (3.21, App 5.12). */
export function holdLonger(until: PlainDate, moreDays: number, shop: OpenDays): PlainDate {
  let on = until;
  for (let left = moreDays; left > 0; left--) on = nextOpenDay(addDays(on, 1), shop);
  return on;
}
