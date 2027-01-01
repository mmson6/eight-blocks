import { atLocal, localTime } from "../shared/local-time";
import { addDays } from "../shared/plain-date";
import { type Door, windowsOn } from "./hold";

/** Somebody has to put the bags on the shelf before anybody comes for them. */
const TO_PUT_THEM_OUT = 60;
/** After that a shop is not closed for a day anymore. */
const DAYS = 60;

/**
 * When bags are really there for somebody who comes. A shop says once at what hour its roasts are ready. On a single day its door can stay closed, or
 * open later (roasters 8.16), or it has days off, or other hours from now on. Then it is the same hour on the next day on which it is open, or an hour
 * after the door opens. On a usual day nothing changes, and in a shop without hours nobody picks up.
 */
export function readyWhenOpen(shop: Door & { readonly timeZone: string }, planned: Date): Date {
  const { day, minutes } = localTime(planned, shop.timeZone);
  const other = shop.otherDays.find((o) => o.day === day);
  const isOtherDoor =
    other !== undefined && (other.isClosed || other.opens !== null || other.closes !== null);
  if (shop.hours.length === 0 || (!isOtherDoor && windowsOn(shop, day).length > 0)) return planned;
  for (let ahead = 0; ahead <= DAYS; ahead++) {
    const on = addDays(day, ahead);
    for (const w of windowsOn(shop, on)) {
      // A day later they are there from the morning on, also in a shop that closes before this hour.
      const isTooLate = minutes >= w.closes && ahead > 0;
      const at = minutes < w.opens || isTooLate ? w.opens + TO_PUT_THEM_OUT : minutes;
      if (at < w.closes) return atLocal(on, at, shop.timeZone);
    }
  }
  return planned;
}
