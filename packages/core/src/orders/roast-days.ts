import { atLocal } from "../shared/local-time";
import { addDays, daysBetween, type PlainDate, weekday } from "../shared/plain-date";
import { nextOpenDay, type OpenDays } from "./hold";

/** "Every Tuesday", as the owner typed it (Web 8.18, table `roast_schedule`). Times are minutes after midnight. */
export interface RoastRhythm {
  readonly id: string;
  /** 0 is Sunday. */
  readonly weekday: number;
  /** 2: every other week, counted from `firstOn`. */
  readonly everyWeeks: number;
  readonly firstOn: PlainDate | null;
  readonly closes: { readonly daysBefore: number; readonly at: number };
  readonly pickup: { readonly daysAfter: number; readonly at: number };
  /** `at` null: nobody said, so the end of a working day. */
  readonly boxesLeave: { readonly daysAfter: number; readonly at: number | null };
  readonly maxBags: number | null;
}

/** One real Tuesday (table `roast`). */
export interface RoastDay {
  readonly rhythmId: string;
  readonly roastOn: PlainDate;
  readonly orderBy: Date;
  readonly pickupFrom: Date;
  readonly boxesLeaveAt: Date;
  readonly maxBags: number | null;
}

/** When a shop does not say when its boxes leave: 5:00 pm. */
const END_OF_THE_DAY = 17 * 60;

/** The hour at which we ask "Did you roast today?" (Web 5.79): six in the evening, or nine in a shop that roasts after closing. */
const ASK_AT = { usual: 18 * 60, late: 21 * 60 } as const;
export const askIfRoastedAt = (roastOn: PlainDate, timeZone: string, roastsLate = false): Date =>
  atLocal(roastOn, roastsLate ? ASK_AT.late : ASK_AT.usual, timeZone);

/**
 * The roasts from `from` until `until`, both included. A day off has no roast. Pickup starts on a day on which
 * the shop is open, so a shop that opens only on Saturdays works too. A shop that only ships has no hours,
 * and then the day after the roast stands for "it is done".
 */
export function roastDays(
  rhythm: RoastRhythm,
  shop: OpenDays & { readonly timeZone: string },
  from: PlainDate,
  until: PlainDate,
): RoastDay[] {
  const days: RoastDay[] = [];
  const first = addDays(from, (rhythm.weekday - weekday(from) + 7) % 7);
  for (let on = first; on <= until; on = addDays(on, 7)) {
    if (rhythm.firstOn !== null) {
      if (on < rhythm.firstOn) continue;
      if (Math.floor(daysBetween(rhythm.firstOn, on) / 7) % rhythm.everyWeeks !== 0) continue;
    }
    if (shop.daysOff.includes(on)) continue;
    const ready = addDays(on, rhythm.pickup.daysAfter);
    days.push({
      rhythmId: rhythm.id,
      roastOn: on,
      orderBy: atLocal(addDays(on, -rhythm.closes.daysBefore), rhythm.closes.at, shop.timeZone),
      pickupFrom: atLocal(
        shop.weekdays.length > 0 ? nextOpenDay(ready, shop) : ready,
        rhythm.pickup.at,
        shop.timeZone,
      ),
      boxesLeaveAt: atLocal(
        addDays(on, rhythm.boxesLeave.daysAfter),
        rhythm.boxesLeave.at ?? END_OF_THE_DAY,
        shop.timeZone,
      ),
      maxBags: rhythm.maxBags,
    });
  }
  return days;
}
