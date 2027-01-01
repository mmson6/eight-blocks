import type { OrderBrief, OrderNow } from "@eightblocks/contracts";
import { mailOf } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import { dayInWords } from "./words";

// One order in a list (App 5.1).

interface Card {
  readonly day: string;
  readonly title: string;
  readonly text: string;
  /** So much of its way is behind it, from 0 to 1. */
  readonly part: number;
}

const friendOf = (o: OrderBrief): string | null => (o.giftFor ? w.friendOf({ to: o.giftFor }) : null);
const on = (o: OrderBrief, moment: string): string => w.dayAt(moment, o.shop.timeZone);
/** The day on which it can be picked up, or comes. */
const dayOf = (o: OrderBrief): string =>
  o.get === "pickup" && o.pickupFrom ? on(o, o.pickupFrom) : (o.arrives?.from ?? o.today);
const arrives = (o: OrderBrief): string =>
  o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "";
const comes = (o: OrderBrief): string =>
  o.get === "shipping"
    ? arrives(o)
    : o.pickupFrom
      ? `Pick up from ${w.deadline(o.pickupFrom, o.shop.timeZone, o.today)}`
      : "";

const today = (o: OrderBrief): string => w.dayNumber(o.today);
const CHOOSE = { title: "Please choose", text: "Something changed", part: 0.3 };

const CARD: w.Says<OrderNow, [OrderBrief], Card> = {
  do_not_drink: (now, o) => {
    const box = mailOf(now);
    const due = box?.is === "on_its_way" ? box.due : box?.is === "late_in_the_mail" ? box.now : null;
    return {
      day: w.dayNumber(due && due > o.today ? due : o.today),
      title: w.sentence(w.notToDrink(friendOf(o))),
      text: "It is on its way. Open this first",
      part: 0.8,
    };
  },
  // With the roast that this is about still ahead, that day. A day that is over would only raise a question.
  asks: (_, o) => ({ day: w.dayNumber(o.roastOn && o.roastOn > o.today ? o.roastOn : o.today), ...CHOOSE }),
  not_ready: (_, o) => ({
    day: w.dayNumber(dayOf(o)),
    title: o.get === "pickup" ? "Not ready yet" : "It has not left yet",
    text: `We asked ${w.shortShop(o.shop.name)}`,
    part: 0.5,
  }),
  new_time: (now, o) => w.say(CARD, now.place, o),
  waits_for_address: (_, o) => ({
    day: w.dayNumber(o.roastOn ?? o.today),
    title: `Waits for ${friendOf(o)}`,
    text: "We asked where it goes",
    part: 0.1,
  }),
  from_the_shelf: (_, o) => ({
    day: w.dayNumber(dayOf(o)),
    title: o.get === "pickup" ? "Set aside for you" : "Being packed",
    text: comes(o),
    part: 0.4,
  }),
  in_a_roast: (now, o) => inARoast(o, now.on),
  roasted: (_, o) => ({
    day: w.dayNumber(dayOf(o)),
    title: o.get === "pickup" ? `Ready ${dayInWords(dayOf(o), o.today)}` : "It is being packed",
    text: comes(o),
    part: 0.65,
  }),
  came_back: (_, o) => CARD.roasted({ is: "roasted" }, o),
  ready: (_, o) => ({
    day: today(o),
    title: "Ready to pick up",
    text: o.holdUntil ? `Until ${w.day(o.holdUntil, o.today)}` : "",
    part: 0.9,
  }),
  stays_in_shop: (now, o) => ({
    day: today(o),
    ...(now.isTold
      ? CHOOSE
      : { title: "It stays in the shop", text: "We look at its roast first", part: 0.5 }),
  }),
  on_its_way: (now, o) => ({
    day: w.dayNumber(now.due ?? o.today),
    title: "On its way",
    text: now.isNamed && now.due ? `Arrives ${w.day(now.due, o.today)}` : arrives(o),
    part: 0.8,
  }),
  late_in_the_mail: (now, o) => ({
    day: w.dayNumber(now.now ?? o.today),
    title: "Your box is late",
    text: now.now ? `Now ${w.onDay(now.now, o.today)}` : `It was to come by ${w.day(now.was, o.today)}`,
    part: 0.8,
  }),
  goes_back: (_, o) => ({
    day: today(o),
    title: "Your box is going back",
    text: `To ${w.shortShop(o.shop.name)}`,
    part: 0.5,
  }),
  given_up: isOver,
  with_them: isOver,
  never_had_it: isOver,
  left_all_the_same: isOver,
  still_there: (_, o) => ({ day: today(o), title: "Not picked up", text: "It is still yours", part: 1 }),
  given_away: isOver,
  cancelled: isOver,
  refunded: isOver,
};
/** An order that is not over: its number, two lines, and how far it is. */
export const cardOfOrder = (o: OrderBrief): Card => w.say(CARD, o.state, o);

function inARoast(o: OrderBrief, roastOn: string): Card {
  // From the day it was ordered to the day it is roasted, up to half of the way.
  const all = Math.max(1, w.daysBetween(on(o, o.placedAt), roastOn));
  const gone = w.daysBetween(on(o, o.placedAt), o.today);
  return {
    day: w.dayNumber(roastOn),
    title: `Roasts ${dayInWords(roastOn, o.today)}`,
    text: comes(o),
    part: 0.15 + 0.35 * Math.min(1, gone / all),
  };
}

/** The bank shows a refund days later. So long the way to it stands in the list, and not the way to buy it once more. */
export const asksForRefund = (o: OrderBrief): boolean =>
  o.state.is === "cancelled" && !o.isTest && !o.isNewBag && w.daysBetween(on(o, o.placedAt), o.today) < 14;

const instead = (now: { readonly instead: "new_bag" | "money"; readonly bags: number }): string =>
  now.instead === "money"
    ? "refunded"
    : `${w.newBags(now.bags)} ${now.bags === 1 ? "comes" : "come"} instead`;
/** Nothing went wrong, so there is room for what it was. */
const whatItWas = (_: unknown, o: OrderBrief): string => {
  if (o.isNewBag) return w.newBags(w.bagsIn(o.coffees));
  return o.giftFor ? `a gift for ${friendOf(o)}` : w.usd(o.totalCents);
};
const WENT: w.Says<OrderNow, [OrderBrief], string> = {
  do_not_drink: (_, o) => w.notToDrink(friendOf(o)),
  asks: () => "please choose",
  given_up: instead,
  never_had_it: instead,
  left_all_the_same: instead,
  with_them: whatItWas,
  still_there: () => "not picked up",
  given_away: () => "not picked up",
  cancelled: () => "cancelled",
  refunded: () => "refunded",
  // Those are not over, and stand above. Between two answers one of them can still be here.
  not_ready: whatItWas,
  new_time: whatItWas,
  waits_for_address: whatItWas,
  from_the_shelf: whatItWas,
  in_a_roast: whatItWas,
  roasted: whatItWas,
  came_back: whatItWas,
  ready: whatItWas,
  stays_in_shop: whatItWas,
  on_its_way: whatItWas,
  late_in_the_mail: whatItWas,
  goes_back: whatItWas,
};
const howItWent = (o: OrderBrief): string => (o.isTest ? "test order" : w.say(WENT, o.state, o));
/** An order that is over: "Mar 29, $26.82", "Feb 22, refunded", "Cancelled. Where is my refund?" */
export const earlierSays = (o: OrderBrief): string =>
  asksForRefund(o)
    ? "Cancelled. Where is my refund?"
    : `${w.monthDay(on(o, o.placedAt), o.today)}, ${howItWent(o)}`;
/** In the list they stand below, in one line. */
function isOver(_: unknown, o: OrderBrief): Card {
  return { day: w.dayNumber(o.today), title: w.sentence(howItWent(o)), text: "", part: 1 };
}
