import { KNOWN_DAYS } from "../shared/limits";
import { atLocal, localTime } from "../shared/local-time";
import type { Cents } from "../shared/money";
import { addDays, daysBetween, type PlainDate, weekday } from "../shared/plain-date";

// The same coffee again and again (Web 12.6 and 12.7, App group 7): on which days, when we say it, and what it costs.

/** "Every month" would be 12 times a year, and four weeks are 13. So we say four weeks. */
export const EVERY_WEEKS = [1, 2, 4] as const;
export type EveryWeeks = (typeof EVERY_WEEKS)[number];

/** The last day whose roasts are there for sure. The plan of a shop grows by one day every night, and the night of today can still be to come. */
export const knownUntil = (today: PlainDate): PlainDate => addDays(today, KNOWN_DAYS - 1);

/** The payment company was silent when orders closed. After so long the roast is planned, and we skip this one. */
export const LATEST_CHARGE_MINUTES = 120;

/** The first days of the rhythm from this day on. `anchor` is any day of it. */
export function daysOfRhythm(
  anchor: PlainDate,
  every: EveryWeeks,
  from: PlainDate,
  count: number,
): PlainDate[] {
  const step = every * 7;
  const first = addDays(anchor, Math.ceil(daysBetween(anchor, from) / step) * step);
  return Array.from({ length: count }, (_, i) => addDays(first, i * step));
}

/** A roast with this coffee that still takes orders. */
export interface RoastToCome {
  readonly id: string;
  readonly roastOn: PlainDate;
  readonly orderBy: Date;
  /** How many bags still fit. null: no limit. */
  readonly room: number | null;
}

/** So many days a roast may be away from the day of the rhythm. Further away it belongs to another turn. */
const REACH: Readonly<Record<EveryWeeks, number>> = { 1: 3, 2: 6, 4: 10 };

export type FoundRoast<R extends RoastToCome = RoastToCome> =
  { readonly roast: R } | { readonly roast: null; readonly because: "no_roast" | "roast_full" };

/**
 * The roast for a day of the rhythm: the one on that day, or the closest one. Shops move a roast, change their day, and take
 * days off, and the rhythm goes on as it was. `after`: the roast of the turn before, so nobody gets two bags of one roast.
 *
 * `until`: the last day about which we know (`knownUntil`). Four weeks after a roast lies just behind it, and the roast of the week before would be the
 * closest one of all that are there. So one that is some days away is no answer as long as a closer one can still come.
 */
export function roastFor<R extends RoastToCome>(
  day: PlainDate,
  every: EveryWeeks,
  roasts: readonly R[],
  o: {
    readonly quantity: number;
    readonly after?: PlainDate | null;
    readonly until?: PlainDate;
  } = { quantity: 1 },
): FoundRoast<R> {
  const away = (r: R) => Math.abs(daysBetween(day, r.roastOn));
  const isClosest = (r: R) => away(r) === 0 || !o.until || addDays(day, away(r) - 1) <= o.until;
  const near = roasts
    .filter((r) => away(r) <= REACH[every] && (!o.after || r.roastOn > o.after) && isClosest(r))
    // Two that are equally far: the earlier one, so nobody runs out of coffee.
    .sort((a, b) => away(a) - away(b) || (a.roastOn < b.roastOn ? -1 : 1));
  const roast = near.find((r) => r.room === null || r.room >= o.quantity);
  return roast ? { roast } : { roast: null, because: near.length > 0 ? "roast_full" : "no_roast" };
}

/** The weekdays of a shop are those of the last two weeks in its plan. The first weeks can still be on its old day. */
const LAST_DAYS = 14;
/**
 * On which day a turn far away will be, as far as anybody can say today. Its roast is not in the plan yet, and the shop keeps its weekdays: where they
 * roast on Tuesdays now, nothing comes on a Friday only because somebody began on one.
 */
export function likelyDay(
  day: PlainDate,
  every: EveryWeeks,
  roasts: readonly Pick<RoastToCome, "roastOn">[],
): PlainDate {
  const days = roasts.map((r) => r.roastOn);
  const last = [...days].sort().at(-1);
  const theirs = new Set(days.filter((on) => last && on > addDays(last, -LAST_DAYS)).map(weekday));
  for (let away = 0; theirs.size > 0 && away <= REACH[every]; away++) {
    // The earlier one of two, as in `roastFor`.
    const on = [addDays(day, -away), addDays(day, away)].find((d) => theirs.has(weekday(d)));
    if (on) return on;
  }
  return day;
}

/**
 * Which rhythms this coffee can keep. A shop that roasts it every other Friday has none for every week. `roasts` are those of
 * the next weeks, and `until` is the last day we know about.
 */
export function rhythmsFor(roasts: readonly RoastToCome[], until: PlainDate): EveryWeeks[] {
  const first = roasts[0];
  if (!first) return [];
  return EVERY_WEEKS.filter((every) => {
    const days = daysOfRhythm(first.roastOn, every, first.roastOn, 5).filter(
      (day) => addDays(day, REACH[every]) <= until,
    );
    let after: PlainDate | null = null;
    return days.every((day) => {
      const { roast } = roastFor(day, every, roasts, { quantity: 1, after });
      after = roast?.roastOn ?? after;
      return roast !== null;
    });
  });
}

const EIGHT = 8 * 60;
/** Eight in the morning of the day before orders close. A whole day to skip it, to change it, or to find another card. */
export const tellAt = (orderBy: Date, timeZone: string): Date =>
  atLocal(addDays(localTime(orderBy, timeZone).day, -1), EIGHT, timeZone);

/** Until then a shop may still add a roast that fits. After that we say that this turn has none. */
export const giveUpOn = (day: PlainDate, timeZone: string): Date =>
  atLocal(addDays(day, -2), EIGHT, timeZone);

/**
 * What this person had chosen, and the shop does not do anymore. way: it does not ship, or nobody can pick up there. grind: it does not grind it so.
 * address: nobody mails coffee to where they live now.
 */
export type NotSo = "way" | "grind" | "address";
/** Why a coffee cannot be had now. `gone`: it does not come back by itself. `NotSo`: it can be had, and only in another way, so they choose first. */
export type NotNow = "gone" | NotSo | "sold_out" | "shop_away" | null;
export const isNotSo = (why: string | null): why is NotSo =>
  why === "way" || why === "grind" || why === "address";

/** At this hour of the shop its break is over. */
export const BACK_AT_MINUTES = EIGHT;

/**
 * Whether a roast can bring it, as far as anybody knows. A shop has to be back before orders for it close. `closes`: null as long as nobody knows
 * the roast, and then the day on which they are back is too early for one on that day.
 * `isSetAside`: we have named the amount and the bank keeps it ready, so it has its place, also when the coffee is over since then. If the shop has gone
 * away since then, it is enough that they are back for the roast.
 */
export const canComeOn = (
  turn: { readonly day: PlainDate; readonly closes: Date | null },
  o: { readonly why: NotNow; readonly backOn: PlainDate | null },
  timeZone: string,
  isSetAside = false,
): boolean => {
  if (o.why !== "shop_away") return isSetAside || (o.why !== "gone" && !isNotSo(o.why));
  if (o.backOn === null) return false;
  if (isSetAside || turn.closes === null) return turn.day > o.backOn;
  return atLocal(o.backOn, BACK_AT_MINUTES, timeZone) < turn.closes;
};

/** The day of the rhythm on which it goes on after a break of the shop. null: nobody knows when they are back. */
export function firstAfterBreak(
  r: { readonly anchor: PlainDate; readonly everyWeeks: EveryWeeks },
  o: { readonly why: NotNow; readonly backOn: PlainDate | null },
  roasts: readonly Pick<RoastToCome, "roastOn">[],
): PlainDate | null {
  if (o.why !== "shop_away" || !o.backOn) return null;
  const [day] = daysOfRhythm(r.anchor, r.everyWeeks, addDays(o.backOn, 1), 1);
  const likely = day && likelyDay(day, r.everyWeeks, roasts);
  return (likely && likely > o.backOn ? likely : day) ?? null;
}

/**
 * A shop that leaves takes orders until its last day. Orders for a turn close with its roast. As long as nobody has named a roast, that
 * is the evening before.
 */
export const isAfterLastDay = (
  lastDay: PlainDate | null,
  turn: { readonly day: PlainDate; readonly closes: Date | null },
  timeZone: string,
): boolean =>
  lastDay !== null && (turn.closes ? localTime(turn.closes, timeZone).day : addDays(turn.day, -1)) > lastDay;

/** A pause that has an end is over so many days before its first roast. Then we say that it goes on. */
const SAY_IT_GOES_ON_DAYS = 4;
export const goesOnAt = (firstDay: PlainDate, timeZone: string): Date =>
  atLocal(addDays(firstDay, -SAY_IT_GOES_ON_DAYS), EIGHT, timeZone);

/** What one turn costs before tax. */
export interface EachTime {
  readonly unit: Cents;
  readonly shipping: Cents;
}
/**
 * Somebody said yes to a price. A lower one counts at once. A higher one counts from the turn after the one in which we said
 * it, so there is at least a week to stop. `later`: what we have to say this time.
 */
export function priceOfTurn(
  agreed: EachTime,
  now: EachTime,
): { readonly pays: EachTime; readonly later: EachTime | null } {
  const less = (a: Cents, b: Cents): Cents => (a < b ? a : b);
  const pays = { unit: less(agreed.unit, now.unit), shipping: less(agreed.shipping, now.shipping) };
  return { pays, later: now.unit > pays.unit || now.shipping > pays.shipping ? now : null };
}

/**
 * What they have said yes to for the turn on this day of the rhythm. null: for one that nobody has planned yet. A higher price counts for the turns after
 * the one in whose letter it stood, also when that one is asked again.
 */
export const agreedFor = (
  r: { readonly agreed: EachTime; readonly next: (EachTime & { readonly after: PlainDate }) | null },
  on: PlainDate | null,
): EachTime => (r.next && (on === null || on > r.next.after) ? r.next : r.agreed);

/** After so many turns in a row without a card that works it waits, until somebody picks one. */
export const CARD_FAILS = 3;
