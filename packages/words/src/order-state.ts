import { bagOf, comesOn, type OrderNow, type OrderPlace, placeOf } from "@eightblocks/core/live";
import { day, dayAndTime, dayAt, days, sentence, shortShop } from "./base";
import { LOOKS_FIRST } from "./order-page";
import {
  bagsIn,
  comesInstead,
  daysLate,
  friendOf,
  ifTheyHaveIt,
  lastNewBag,
  MONEY_WENT_BACK,
  newBags,
  notToDrink,
} from "./orders";
import { type Says, say } from "./says";

// What the customer reads about where an order is, on the website and in the app alike. `OrderNow` in packages/core says what each situation is.

type In<Is extends OrderPlace["is"]> = Extract<OrderPlace<Date | string>, { readonly is: Is }>;
interface Said {
  readonly state: string;
  readonly title: string;
  readonly text: string;
}

interface Stop {
  readonly kind: "quality" | "safety";
  readonly fineAgain: boolean;
}
/** A roast that could hurt somebody, and nobody has said yet that it is fine after all. */
const isDanger = (s: Stop): boolean => s.kind === "safety" && !s.fineAgain;

export function stays(
  now: In<"stays_in_shop">,
  o: {
    readonly items: readonly { readonly quantity: number }[];
    readonly stops: readonly Stop[];
    readonly gift?: { readonly to: string } | null;
  },
): Said {
  const bags = bagsIn(o.items);
  const then = now.isTold ? `You choose: ${newBags(bags)}, or your money back.` : LOOKS_FIRST;
  return {
    state: "Stopped",
    title: bags === 1 ? "This bag stays in the shop" : "These bags stay in the shop",
    text: `${then}${o.stops.some(isDanger) ? ` ${ifTheyHaveIt(o.gift, bags)}.` : ""}`,
  };
}

/** What they have in its place, as a title. */
const inItsPlace = (now: In<"given_up" | "never_had_it" | "left_all_the_same">): string =>
  now.instead === "money" ? MONEY_WENT_BACK : comesInstead(now.bags);

export const givenUp = (now: In<"given_up">): Said => ({
  state: now.box.is === "late_in_the_mail" ? daysLate(now.box.days) : "It did not come",
  title: inItsPlace(now),
  text: now.box.is === "goes_back" ? "" : "If this one still turns up, it is yours.",
});

/** They have told us how it tasted, so they have it, and nobody at the shop has pressed "Hand over". */
export const TASTED: Said = { state: "Picked up", title: MONEY_WENT_BACK, text: "" };

export function neverHadIt(
  now: In<"never_had_it">,
  o: { readonly items: readonly { readonly stopped: boolean }[] },
): Said {
  const title = inItsPlace(now);
  switch (now.because) {
    case "somebody_else":
      return { state: "Somebody else has it", title, text: "" };
    case "not_there":
      return { state: "It was not there", title, text: "" };
    case "never_left": {
      const state = o.items.some((i) => i.stopped) ? "Stopped" : "Replaced";
      return { state, title, text: "This one never left the shop." };
    }
  }
}

export function leftAllTheSame(
  now: In<"left_all_the_same">,
  o: {
    readonly state: OrderNow<Date | string>;
    readonly stops: readonly (Stop & { readonly stayed: boolean })[];
    readonly gift: { readonly to: string } | null;
  },
): Said {
  const friend = friendOf(o.gift);
  const keep = friend ? `${sentence(friend)} can keep it` : "Keep it, or give it away";
  const danger = friend ? sentence(notToDrink(friend)) : "Please do not drink what is in it";
  const another = now.bags === 1 ? "Another bag comes as well." : "The new bags come as well.";
  return {
    state: "The first box comes all the same",
    // After two months the state does not warn anymore. Nobody should drink it then, either.
    title: o.state.is === "do_not_drink" || o.stops.some((s) => isDanger(s) && !s.stayed) ? danger : keep,
    text: now.instead === "money" ? `${MONEY_WENT_BACK}.` : another,
  };
}

// ---- What happened, and what comes next ----

export interface OrderStep {
  readonly name: string;
  readonly detail: string;
  readonly state: "done" | "next" | "later";
}
export interface OrderOnItsWay {
  readonly state: OrderNow<Date | string>;
  readonly get: "pickup" | "shipping";
  readonly today: string;
  readonly shop: { readonly name: string; readonly timeZone: string };
  readonly placedAt: string;
  readonly roastOn: string | null;
  readonly roastedOn: string | null;
  readonly roastedAt: string | null;
  readonly pickupFrom: string | null;
  readonly readyAt: string | null;
  readonly holdUntil: string | null;
  readonly shippedAt: string | null;
  readonly gotItAt: string | null;
  readonly arrives: { readonly from: string; readonly until: string } | null;
  readonly box: { readonly expectedOn: string | null } | null;
  readonly newBags: readonly { readonly number: string; readonly state: "comes" | "there" | "off" }[];
  readonly choice: { readonly answerBy: string } | null;
  readonly gift: { readonly to: string; readonly asked: { readonly answerBy: string } | null } | null;
}
/** One step, before it is known which of them is the next one. */
type Plain = readonly [name: string, detail: string, isDone: boolean];

const moment = (o: OrderOnItsWay, at: string): string => dayAndTime(at, o.shop.timeZone, o.today);
const dayOf = (o: OrderOnItsWay, at: string): string => day(dayAt(at, o.shop.timeZone), o.today);

/** `tells`: how somebody hears of it, "We email you" or "You get a notice". */
export function orderSteps(o: OrderOnItsWay, tells: string): readonly OrderStep[] {
  const all: readonly Plain[] = [["Ordered", dayOf(o, o.placedAt), true], ...afterOrdering(o, tells)];
  const next = all.findIndex(([, , isDone]) => !isDone);
  return all.map(([name, detail], i) => ({
    name,
    detail,
    state: next === -1 || i < next ? "done" : i === next ? "next" : "later",
  }));
}
function afterOrdering(o: OrderOnItsWay, tells: string): readonly Plain[] {
  const { state, choice } = o;
  // Nobody can make it, and no other day is agreed yet.
  if (state.is === "asks" && state.about === "cannot_make" && !state.isPart && choice)
    return [["You choose", `By ${moment(o, choice.answerBy)}`, false]];
  const place = placeOf(state);
  const isOver = place.is === "cancelled" || place.is === "refunded" || place.is === "waits_for_address";
  return [...(isOver ? [] : roasting(o)), ...say(THEN, place, o, tells)];
}

function roasting(o: OrderOnItsWay): readonly Plain[] {
  const on = o.roastedOn ?? o.roastOn;
  if (!on) return [];
  if (o.roastedOn === null && bagOf(o.state) === "to_come") return [["Roasts", day(on, o.today), false]];
  return [["Roasted", on === o.today && o.roastedAt ? moment(o, o.roastedAt) : day(on, o.today), true]];
}

const shipped = (o: OrderOnItsWay): readonly Plain[] =>
  o.shippedAt ? [["Shipped", moment(o, o.shippedAt), true]] : [];
/** What comes after the roast, or in place of it. */
const atTheShop = (_: unknown, o: OrderOnItsWay, tells: string): readonly Plain[] =>
  o.get === "pickup"
    ? atTheCounter(o, tells)
    : [
        ["Leaves", tells, false],
        ["Arrives", arrives(o), false],
      ];
const inTheMail = (_: unknown, o: OrderOnItsWay): readonly Plain[] => [
  ...shipped(o),
  ["Arrives", arrives(o), false],
];
/** The way back is no way to them. After it the box is packed once more. */
const back = (name: string, o: OrderOnItsWay): readonly Plain[] => [
  ...shipped(o),
  [name, o.choice ? "You choose" : shortShop(o.shop.name), false],
];
/** They never had it, and something else came in its place. */
const replaced = (
  now: In<"given_up" | "never_had_it" | "left_all_the_same">,
  o: OrderOnItsWay,
): readonly Plain[] => [
  ...(o.readyAt ? [["Ready", moment(o, o.readyAt), true] as const] : []),
  ...shipped(o),
  now.instead === "money"
    ? ["Money back", "", true]
    : [`${sentence(newBags(now.bags))} instead`, lastNewBag(o.newBags)?.number ?? "", true],
];
const nobodyCame = (now: In<"still_there" | "given_away">, o: OrderOnItsWay): readonly Plain[] => [
  ...(o.readyAt ? [["Ready", dayOf(o, o.readyAt), true] as const] : []),
  ...(o.holdUntil ? [["Held until", day(o.holdUntil, o.today), true] as const] : []),
  ["Last day to get it", day(now.until, o.today), now.is === "given_away"],
];

const THEN: Says<OrderPlace<Date | string>, [OrderOnItsWay, string], readonly Plain[]> = {
  waits_for_address: (_, o, tells) => [
    [`${friendOf(o.gift)} says where`, o.gift?.asked ? `By ${moment(o, o.gift.asked.answerBy)}` : "", false],
    ["Roasts", o.roastOn ? day(o.roastOn, o.today) : "", false],
    ["Arrives", tells, false],
  ],
  from_the_shelf: atTheShop,
  in_a_roast: atTheShop,
  roasted: atTheShop,
  came_back: (_, o, tells) =>
    o.state.is === "asks" && o.state.about === "returned"
      ? back("Back at the shop", o)
      : atTheShop(_, o, tells),
  ready: atTheShop,
  stays_in_shop: (now) => [["Stopped", now.isTold ? "You choose" : "We look at it", false]],
  on_its_way: inTheMail,
  late_in_the_mail: inTheMail,
  goes_back: (_, o) => back("Going back", o),
  given_up: replaced,
  with_them: (_, o, tells) =>
    o.get === "pickup"
      ? atTheCounter(o, tells)
      : [...shipped(o), ["Delivered", o.gotItAt ? moment(o, o.gotItAt) : "", true]],
  never_had_it: replaced,
  left_all_the_same: replaced,
  still_there: nobodyCame,
  given_away: nobodyCame,
  cancelled: () => [],
  refunded: () => [],
};

/** "Arrives", and when: the day that USPS names, or the days that we have promised. */
function arrives(o: OrderOnItsWay): string {
  const place = placeOf(o.state);
  if (place.is === "late_in_the_mail" && !place.now) return daysLate(place.days);
  // USPS names a day as soon as there is a label.
  const due = o.box?.expectedOn ? comesOn({ ...o, expectedOn: o.box.expectedOn }) : null;
  if (due) return day(due, o.today);
  return o.arrives ? days(o.arrives.from, o.arrives.until) : "A few days after that";
}

function atTheCounter(o: OrderOnItsWay, tells: string): readonly Plain[] {
  const isLate = (o.state.is === "asks" ? o.state.meanwhile : o.state).is === "not_ready";
  // A bag from the shelf has no hour of its own.
  const due = o.pickupFrom
    ? `${isLate ? "Due " : ""}${moment(o, o.pickupFrom)}`
    : isLate
      ? `We asked ${shortShop(o.shop.name)}`
      : tells;
  return [
    o.readyAt ? ["Ready", moment(o, o.readyAt), bagOf(o.state) === "with_them"] : ["Ready", due, false],
    o.gotItAt ? ["Picked up", moment(o, o.gotItAt), true] : ["Picked up", "Say your name", false],
  ];
}
