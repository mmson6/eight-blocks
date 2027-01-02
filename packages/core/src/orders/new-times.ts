import { atLocal, localTime } from "../shared/local-time";
import { addDays } from "../shared/plain-date";
import { type Door, windowsOn } from "./hold";

/** So far ahead a new time can be. After that it is another day, and the roast moves. */
export const NEW_TIME_DAYS = 2;
const HALF_HOUR = 30;

/**
 * "Not yet? Tell them when." (roasters 2.12): the hours that a tap can promise for bags that are late. In an hour, an hour and a half after that, and
 * the next time the door opens on another day. Somebody has to get there before the shop closes, so nothing lies in its last half hour.
 */
export function newTimes(shop: Door & { readonly timeZone: string }, now: Date): Date[] {
  const { day, minutes } = localTime(now, shop.timeZone);
  const soon = Math.ceil((minutes + 60) / HALF_HOUR) * HALF_HOUR;
  const windows = windowsOn(shop, day);
  const isOpenAt = (at: number) => windows.some((w) => at >= w.opens && at <= w.closes - HALF_HOUR);
  const today = [soon, soon + 3 * HALF_HOUR].filter(isOpenAt).map((at) => atLocal(day, at, shop.timeZone));
  // Early in the morning the first hour that fits is when the door opens.
  const opensToday = windows.find((w) => w.opens > soon);
  if (today.length === 0 && opensToday) today.push(atLocal(day, opensToday.opens, shop.timeZone));
  for (let ahead = 1; ahead <= NEW_TIME_DAYS; ahead++) {
    const [first] = windowsOn(shop, addDays(day, ahead));
    if (first) return [...today, atLocal(addDays(day, ahead), first.opens, shop.timeZone)];
  }
  return today;
}
