import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";

// "Blue Door roasts tomorrow. Order by 6:00 pm today" (Web 5.10). Many roasters roast once or twice a week, and
// their followers hear before each roast. Others roast every weekday. Five emails a week is how people leave.

/** A shop with more roast days than this in its week writes to a follower once a week. */
export const TELL_BEFORE_EACH = 2;

/**
 * The morning on which followers hear about a roast: the last day to order. If orders close before noon, the
 * day before, because at 8:00 am it would be too late.
 */
export const dayToTell = (closes: { readonly on: PlainDate; readonly hour: number }): PlainDate =>
  closes.hour >= 12 ? closes.on : addDays(closes.on, -1);

export interface RoastToTell {
  readonly id: string;
  /** From `dayToTell`. */
  readonly tellOn: PlainDate;
  readonly coffees: readonly string[];
  /** One of its coffees ends with it. */
  readonly isLastOfOne?: boolean;
}

/**
 * The roast one follower hears about this morning, or null. From a shop that roasts often it is one a week:
 * the last one of a coffee, else the first with a coffee this person has bought, otherwise the next one.
 */
export function roastToTell(o: {
  readonly today: PlainDate;
  /** The roast days in the shop's week (Web 8.6). */
  readonly roastDays: number;
  /** The open roasts of one shop. */
  readonly roasts: readonly RoastToTell[];
  readonly bought: readonly string[];
  readonly lastToldOn: PlainDate | null;
}): string | null {
  const week = o.roasts
    .filter((r) => r.tellOn >= o.today && daysBetween(o.today, r.tellOn) < 7)
    .sort((a, b) => (a.tellOn < b.tellOn ? -1 : 1));
  const now = week.filter((r) => r.tellOn === o.today);
  const first = now[0];
  if (!first) return null;
  if (o.roastDays <= TELL_BEFORE_EACH) return first.id;
  if (o.lastToldOn !== null && daysBetween(o.lastToldOn, o.today) < 7) return null;
  const theirs =
    week.find((r) => r.isLastOfOne) ?? week.find((r) => r.coffees.some((c) => o.bought.includes(c)));
  if (!theirs) return first.id;
  return theirs.tellOn === o.today ? theirs.id : null;
}
