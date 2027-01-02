import { atLocal, localTime } from "../shared/local-time";
import { addDays, type PlainDate, weekday } from "../shared/plain-date";

/** The door is open from then until then, in minutes after midnight. */
export interface DoorWindow {
  readonly opens: number;
  readonly closes: number;
}
/** One day that is not like the others: it closes earlier, opens later, stays closed, or only has a sentence for whoever comes. */
export interface OtherDay {
  readonly day: PlainDate;
  readonly isClosed: boolean;
  /** null: as always. */
  readonly opens: number | null;
  readonly closes: number | null;
  readonly note: string | null;
}
/** Everything that says when somebody can walk in: the hours of a week, the days off, and single days. */
export interface Door {
  readonly hours: readonly (DoorWindow & { readonly weekday: number })[];
  readonly daysOff: readonly PlainDate[];
  readonly otherDays: readonly OtherDay[];
}

const hasOwnHours = (o: OtherDay): boolean => o.opens !== null || o.closes !== null;

/** When the door is open on this day, the first time first. Empty: it stays closed. A single day goes before the days off. */
export function windowsOn(shop: Door, day: PlainDate): DoorWindow[] {
  const other = shop.otherDays.find((o) => o.day === day);
  if (other?.isClosed) return [];
  const isOff = shop.daysOff.includes(day);
  const usual = isOff
    ? []
    : shop.hours
        .filter((h) => h.weekday === weekday(day))
        .sort((a, b) => a.opens - b.opens)
        .map(({ opens, closes }) => ({ opens, closes }));
  if (!other || !hasOwnHours(other)) return usual;
  const from = other.opens ?? usual[0]?.opens;
  const until = other.closes ?? usual.at(-1)?.closes;
  if (from === undefined || until === undefined || from >= until) return [];
  // A break at noon stays, as far as it still lies between the two.
  const left = usual
    .map((w) => ({ opens: Math.max(w.opens, from), closes: Math.min(w.closes, until) }))
    .filter((w) => w.opens < w.closes);
  return left.length === 0
    ? [{ opens: from, closes: until }]
    : left.map((w, i) => ({
        opens: i === 0 ? from : w.opens,
        closes: i === left.length - 1 ? until : w.closes,
      }));
}

/** The door should have been open at some moment between these two. */
export function wasOpen(shop: Door & { readonly timeZone: string }, from: Date, until: Date): boolean {
  const last = localTime(until, shop.timeZone).day;
  for (let on = localTime(from, shop.timeZone).day; on <= last; on = addDays(on, 1))
    for (const w of windowsOn(shop, on))
      if (atLocal(on, w.opens, shop.timeZone) <= until && atLocal(on, w.closes, shop.timeZone) > from)
        return true;
  return false;
}

/**
 * The hours of the next seven days, each under the name of its weekday. So a page that knows only the hours of a week is right as well: an
 * app that is a year old, an email, a notice.
 */
export function hoursFromToday(shop: Door, today: PlainDate): (DoorWindow & { readonly weekday: number })[] {
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i)).flatMap((day) =>
    windowsOn(shop, day).map((w) => ({ weekday: weekday(day), ...w })),
  );
  // Closed for the whole week: then the usual ones say when it opens again, together with the days off.
  return week.length > 0 ? week : [...shop.hours];
}

/** When people can come: the weekdays with hours (Web 8.7), without the days off (8.10). */
export interface OpenDays {
  /** 0 is Sunday. */
  readonly weekdays: readonly number[];
  readonly daysOff: readonly PlainDate[];
  readonly otherDays?: readonly OtherDay[];
}

const otherOn = (day: PlainDate, shop: OpenDays): OtherDay | undefined =>
  shop.otherDays?.find((o) => o.day === day);
/** Nobody can come on a day that is off for everybody, whatever the weekday says. */
const isOff = (day: PlainDate, shop: OpenDays): boolean => {
  const other = otherOn(day, shop);
  return other?.isClosed === true || (shop.daysOff.includes(day) && !(other && hasOwnHours(other)));
};
const isOpen = (day: PlainDate, shop: OpenDays): boolean => {
  const other = otherOn(day, shop);
  return (
    !isOff(day, shop) && (shop.weekdays.includes(weekday(day)) || (other !== undefined && hasOwnHours(other)))
  );
};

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
    if (!isOff(on, shop)) left -= 1;
  }
  return nextOpenDay(on, shop);
}

/** The shop was closed, or the bag was not ready: so many more days on which it is open (3.21, App 5.12). */
export function holdLonger(until: PlainDate, moreDays: number, shop: OpenDays): PlainDate {
  let on = until;
  for (let left = moreDays; left > 0; left--) on = nextOpenDay(addDays(on, 1), shop);
  return on;
}
