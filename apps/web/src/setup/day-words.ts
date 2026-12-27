import type { RoastRhythm } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { plusDays } from "../work/line-words";

export const WEEK = [1, 2, 3, 4, 5, 6, 0] as const;
export const DAY_NAMES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

/** "tuesday" in an address is day 2. */
export const weekdayFrom = (name: string): number | null => {
  const at = (DAY_NAMES as readonly string[]).indexOf(name);
  return at < 0 ? null : at;
};

const shift = (weekday: number, days: number): number => (((weekday + days) % 7) + 7) % 7;

/** "Mon, 6:00 pm": when orders for a Tuesday close. */
export const closesWords = (d: Pick<RoastRhythm, "weekday" | "closes">): string =>
  `${w.weekdayShort(shift(d.weekday, -d.closes.daysBefore))}, ${w.clock(d.closes.at)}`;
export const pickupWords = (d: Pick<RoastRhythm, "weekday" | "pickup">): string =>
  `${w.weekdayShort(shift(d.weekday, d.pickup.daysAfter))}, ${w.clock(d.pickup.at)}`;

/** Weekdays as choices: so many days before, or after, the roast. */
export const daysAround = (weekday: number, direction: -1 | 1, most = 6) =>
  Array.from({ length: most + 1 }, (_, n) => ({
    value: String(n),
    weekday: shift(weekday, direction * n),
    label: n === 0 ? `${w.weekdayShort(weekday)}, same day` : w.weekdayShort(shift(weekday, direction * n)),
  }));

/** Times to choose from, every half hour. A time between two of them stays in the list. */
export const timesOfDay = (now: number | null, from = 5 * 60, until = 22 * 60) =>
  [
    ...new Set([
      ...Array.from({ length: (until - from) / 30 + 1 }, (_, n) => from + n * 30),
      ...(now === null ? [] : [now]),
    ]),
  ]
    .sort((a, b) => a - b)
    .map((t) => ({ value: String(t), label: w.clock(t) }));

/** The next date with this weekday. `from`: not before this day. */
export function nextOn(weekday: number, from: string): string {
  const today = new Date(`${from}T00:00:00Z`).getUTCDay();
  return plusDays(from, (weekday - today + 7) % 7);
}
