import type { Order, RoastLine, ShelfBag } from "@eightblocks/contracts";
import { atLocal, bagOf, comesOn, isUnderWay, placeOf, plainDate } from "@eightblocks/core/live";
import { fieldOf } from "@eightblocks/phone/look/colors";
import * as w from "@eightblocks/words";
import { ageOf } from "../shelf/words";

// What stands on the home screen in the next two weeks (App 9.7 to 9.9). A widget cannot ask our server. So the phone gets every change in
// advance, and each one begins at its own moment, also without a signal. None says more than we know today: "Ready" comes with our news.

/** From this moment on it says this, until the next one. */
export interface Turn<Says> {
  readonly from: number;
  readonly says: Says;
}

/** Everything is a word already, because what draws it knows nothing else. */
export interface CardSays {
  /** "20": the day of the month, as large as it goes. */
  readonly day: string;
  readonly title: string;
  readonly line: string;
  /** The coffee, for whoever has the wider one. */
  readonly more: string;
  readonly ground: string;
  readonly ink: string;
  readonly soft: string;
  /** The address of the cut-out bag. null: there is none. */
  readonly bag: string | null;
  /** So many of the four steps of an order are done: ordered, roasted, ready, picked up. null: it is not about an order. */
  readonly steps: number | null;
  /** The page behind it, as on the website. */
  readonly opens: string;
}
export interface HomeBag {
  readonly name: string;
  readonly days: string;
  readonly state: string;
  readonly color: string;
  /** Where it stands between the roast and its end, from 0 to 1. */
  readonly part: number;
}
export interface ShelfSays {
  readonly title: string;
  /** The first ones, the oldest open bag first. */
  readonly bags: readonly HomeBag[];
  /** In place of them, if there is none. */
  readonly line: string;
  readonly opens: string;
}

const DAY_MS = 86_400_000;
/** So far ahead the phone knows what to say. */
export const AHEAD_DAYS = 14;
const later = (day: string, n: number): string =>
  new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
const midnight = (day: string, zone: string): number => atLocal(plainDate(day), 0, zone).getTime();

/** The moments at which a word like "today" changes, and those that a thing brings along. */
function moments(now: Date, zone: string, more: readonly (number | null)[] = []): number[] {
  const today = w.dayAt(now, zone);
  const nights = Array.from({ length: AHEAD_DAYS }, (_, i) => midnight(later(today, i + 1), zone));
  const until = nights.at(-1) ?? now.getTime();
  const all = [...nights, ...more.filter((m) => m !== null)].filter((m) => m > now.getTime() && m <= until);
  return [now.getTime(), ...new Set(all.sort((a, b) => a - b))];
}
/** Two in a row that say the same are one. */
const without = <S>(turns: readonly Turn<S>[]): Turn<S>[] =>
  turns.filter((t, i) => i === 0 || JSON.stringify(t.says) !== JSON.stringify(turns[i - 1]?.says));

const looks = (look: { readonly color: string; readonly bag: string | null }) => {
  const { field, ink, soft } = fieldOf(look.color);
  return { ground: field, ink, soft, bag: look.bag };
};

/** Nobody has opened the app for two weeks. An old day would be worse than none. */
const OLD: Pick<CardSays, "day" | "title" | "line" | "more" | "steps" | "bag"> = {
  day: "",
  title: "Open the app once",
  line: "Then this is right again",
  more: "",
  steps: null,
  bag: null,
};

/**
 * They have to say how it goes on: the shop cannot make it, or its roast was stopped. Nothing that was planned is true before that. A day that
 * moved for the first time is no such question, because whoever says nothing takes the new one.
 */
const isAsked = ({ state }: Order): boolean =>
  placeOf(state).is === "stays_in_shop" || (state.is === "asks" && state.about !== "stop" && !state.mayWait);
export const CHOOSE = "Please choose";

const coffeesOf = (o: Order): string => w.list(w.eachCoffee(o.items).map((i) => w.shortCoffee(i.name)));

/** One order at one moment. null: it is over by then. */
function orderAt(o: Order, at: Date): Omit<CardSays, "opens"> | null {
  const zone = o.shop.timeZone;
  const today = w.dayAt(at, zone);
  const shop = w.shortShop(o.shop.name);
  const says = (day: string, title: string, line: string, steps: number) => ({
    day: w.dayNumber(day),
    title,
    line,
    more: coffeesOf(o),
    steps,
    ...looks(o.items[0]?.look ?? { color: "straw", bag: null }),
  });
  const on = (day: string): string => w.when(day, today);
  const place = placeOf(o.state);
  const bag = bagOf(o.state);
  if (o.state.is === "do_not_drink")
    return {
      ...says(today, w.sentence(w.notToDrink(w.friendOf(o.gift))), `Your order from ${shop}`, 3),
      day: "",
    };
  if (isAsked(o)) {
    const stop = o.stops.find((s) => s.choice === null);
    // After that it goes on without them, and only the app knows how.
    if (o.choice ? at >= new Date(o.choice.answerBy) : stop?.chooseBy && today > stop.chooseBy) return null;
    const [title, line] =
      o.state.is === "asks"
        ? [CHOOSE, `About your order from ${shop}`]
        : ["Please wait", `${shop} looks at this roast first`];
    return { ...says(today, title, line, 1), day: "" };
  }
  if (o.get === "shipping") {
    // The day of this moment, and not the one on which the phone heard of it.
    const due = comesOn({ ...o, today, expectedOn: o.box?.expectedOn ?? null });
    if (!due) return says(today, "Being packed", `From ${shop}`, 2);
    if (place.is === "goes_back") return { ...says(today, "On its way back", `To ${shop}`, 2), day: "" };
    if (bag !== "with_the_mail" && o.roastOn && today <= o.roastOn)
      return says(o.roastOn, `Roasts ${on(o.roastOn)}`, `Arrives ${w.day(due, today)}`, 1);
    // The mail decides about the day, and we hear of it only in the app.
    return today > due
      ? says(due, "On its way", `It was due ${w.day(due, today)}`, 3)
      : says(due, `Arrives ${on(due)}`, `From ${shop}`, bag === "with_the_mail" ? 3 : 2);
  }
  if (place.is === "ready") {
    if (o.holdUntil && today > o.holdUntil) return null;
    const open = w.openNext(o.shop.hours, at, zone, o.shop.closedDays);
    const until = o.holdUntil ? `Until ${w.day(o.holdUntil, today)}` : "";
    if (!open) return says(today, `Ready at ${shop}`, until, 3);
    return open.now
      ? says(today, `Ready at ${shop}`, `Open until ${w.clock(open.closes)}`, 3)
      : says(open.day, `Ready at ${shop}`, `Opens ${on(open.day)}, ${w.clock(open.opens)}`, 3);
  }
  const from = o.pickupFrom;
  if (!from) return says(today, "Set aside for you", `At ${shop}. We tell you when`, 2);
  const day = w.dayAt(from, zone);
  // The hour that was promised is over, and this phone has heard nothing since. Only the app knows more.
  if (at.getTime() >= Date.parse(from)) return says(day, "Wait for our notice", `From ${shop}`, 2);
  const pickup = `Pick up ${on(day)}, ${w.time(from, zone)}`;
  if (bag === "to_come" && o.roastOn && today <= o.roastOn)
    return says(o.roastOn, `Roasts ${on(o.roastOn)}`, pickup, 1);
  return says(day, `Pick up ${on(day)}`, `From ${w.time(from, zone)} at ${shop}`, bag === "to_come" ? 1 : 2);
}

const isOnItsWay = (o: Order): boolean =>
  isUnderWay(o.state) &&
  !["waits_for_address", "still_there", "given_up"].includes(placeOf(o.state).is) &&
  !o.isTest;
/** What somebody has to do next stands first: not to drink one, a question, a bag that is ready, then the nearest day. */
const byUrgency = (a: Order, b: Order): number =>
  Number(b.state.is === "do_not_drink") - Number(a.state.is === "do_not_drink") ||
  Number(isAsked(b)) - Number(isAsked(a)) ||
  Number(placeOf(b.state).is === "ready") - Number(placeOf(a.state).is === "ready") ||
  (a.pickupFrom ?? a.arrives?.from ?? "9").localeCompare(b.pickupFrom ?? b.arrives?.from ?? "9");

/** "My next pickup". Without an order it is the next roast that somebody can still order for. */
export function pickupTurns(
  orders: readonly Order[],
  roasts: readonly RoastLine[],
  now: Date,
  isIn: boolean,
): Turn<CardSays>[] {
  const mine = orders.filter(isOnItsWay).sort(byUrgency);
  const [first] = mine;
  if (!first) return roastTurns(roasts, [], now, isIn);
  const zone = first.shop.timeZone;
  const doors = mine.flatMap((o) => (placeOf(o.state).is === "ready" ? doorsOf(o, now) : []));
  const all = moments(now, zone, [
    ...mine.map((o) => (o.pickupFrom ? Date.parse(o.pickupFrom) : null)),
    ...mine.map((o) => (o.choice ? Date.parse(o.choice.answerBy) : null)),
    ...doors,
  ]);
  const end = all.at(-1) ?? 0;
  return without(
    all.map((from) => {
      const at = new Date(from);
      const found = from === end && all.length > 1 ? undefined : mine.find((o) => orderAt(o, at) !== null);
      const says = found && orderAt(found, at);
      if (found && says) return { from, says: { ...says, opens: `/orders/${found.number}` } };
      return {
        from,
        says: { ...looks(first.items[0]?.look ?? { color: "straw", bag: null }), ...OLD, opens: "/orders" },
      };
    }),
  );
}
/** When the door opens and closes on the next days. */
function doorsOf(o: Order, now: Date): number[] {
  const all: number[] = [];
  let at = now;
  for (let i = 0; i < 16; i++) {
    const open = w.openNext(o.shop.hours, at, o.shop.timeZone, o.shop.closedDays);
    if (!open) break;
    const closes = atLocal(plainDate(open.day), open.closes, o.shop.timeZone);
    all.push(atLocal(plainDate(open.day), open.opens, o.shop.timeZone).getTime(), closes.getTime());
    at = closes;
  }
  return all;
}

/** "The next roast", of the roasteries that somebody follows, or else of the nearest ones. */
export function roastTurns(
  roasts: readonly RoastLine[],
  follows: readonly string[],
  now: Date,
  isIn: boolean,
): Turn<CardSays>[] {
  const theirs = roasts.filter((r) => follows.includes(r.shop.slug));
  const all = [...(theirs.length > 0 ? theirs : roasts)].sort((a, b) => a.orderBy.localeCompare(b.orderBy));
  const [first] = all;
  const quiet = {
    ...looks({ color: "straw", bag: null }),
    ...OLD,
    ...(isIn || first ? {} : { title: "Open the app once", line: "Then the next roast stands here" }),
    opens: "/",
  };
  if (!first) return [{ from: now.getTime(), says: quiet }];
  return without(
    moments(
      now,
      first.timeZone,
      all.map((r) => Date.parse(r.orderBy)),
    ).map((from) => {
      const next = all.find((r) => Date.parse(r.orderBy) > from);
      if (!next) return { from, says: quiet };
      const today = w.dayAt(new Date(from), next.timeZone);
      const by = w.dayAt(next.orderBy, next.timeZone);
      const hour = w.time(next.orderBy, next.timeZone);
      return {
        from,
        says: {
          day: w.dayNumber(next.on),
          title: `Roasts ${w.when(next.on, today)}`,
          line: `${w.shortShop(next.shop.name)}, order by ${by === today ? hour : w.deadline(next.orderBy, next.timeZone, today)}`,
          more: w.list(next.coffees.slice(0, 2).map(w.shortCoffee)),
          steps: null,
          ...looks(next.look),
          opens: "/",
        },
      };
    }),
  );
}

const STATE = {
  frozen: "Frozen",
  best_from_today: "Best from today",
  best: "At its best",
  past: "Past its best",
} as const;
const bagsShown = 3;

/** "Coffee at home": how old each bag is on each of the next days. */
export function shelfTurns(
  bags: readonly ShelfBag[],
  now: Date,
  timeZone: string,
  isIn: boolean,
): Turn<ShelfSays>[] {
  const mine = bags
    .filter((b) => b.cups > 0)
    .sort((a, b) => Number(a.state === "frozen") - Number(b.state === "frozen") || b.daysOld - a.daysOld)
    .slice(0, bagsShown);
  const nothing = {
    title: "At home",
    bags: [],
    line: isIn ? "No bag at home. Scan one" : "Open the app once and sign in",
    opens: isIn ? "/scan" : "/shelf",
  };
  if (mine.length === 0) return [{ from: now.getTime(), says: nothing }];
  const today = w.dayAt(now, timeZone);
  const all = moments(now, timeZone);
  return without(
    all.map((from, i) => {
      if (i === all.length - 1)
        return { from, says: { ...nothing, line: "Open the app once", opens: "/shelf" } };
      const on = w.dayAt(new Date(from), timeZone);
      const gone = Math.round((Date.parse(on) - Date.parse(today)) / DAY_MS);
      return {
        from,
        says: {
          title: "At home",
          bags: mine.map((b) => homeBag(b, on, b.state === "frozen" ? 0 : gone)),
          line: "",
          opens: "/shelf",
        },
      };
    }),
  );
}
function homeBag(b: ShelfBag, on: string, gone: number): HomeBag {
  const age = ageOf(b, on);
  const days = b.daysOld + gone;
  const isLast = b.runsOutOn !== null && on >= b.runsOutOn && b.state !== "frozen";
  const end = Math.max(1, (Date.parse(b.best.until) - Date.parse(b.roastedOn)) / DAY_MS);
  return {
    name: w.shortCoffee(b.name),
    days: String(days),
    state: isLast ? "The last cups" : age === "rests" ? `Best from ${w.when(b.best.from, on)}` : STATE[age],
    color: fieldOf(b.look.color).field,
    part: Math.min(1, days / end),
  };
}
