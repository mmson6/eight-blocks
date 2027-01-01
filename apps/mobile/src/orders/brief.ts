import type { OrderBrief } from "@eightblocks/contracts";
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

/** An order that is not over: its number, two lines, and how far it is. */
export function cardOfOrder(o: OrderBrief): Card {
  return somethingIsUp(o) ?? itGoesWell(o);
}

function somethingIsUp(o: OrderBrief): Card | null {
  const { today } = o;
  if (o.doNotDrink) {
    const due = w.comesOn(o);
    return {
      day: w.dayNumber(due && due > today ? due : today),
      title: w.sentence(w.notToDrink(friendOf(o))),
      text: "It is on its way. Open this first",
      part: 0.8,
    };
  }
  if (o.asks)
    return {
      // With the roast that this is about still ahead, that day. A day that is over would only raise a question.
      day: w.dayNumber(o.roastOn && o.roastOn > today ? o.roastOn : today),
      title: "Please choose",
      text: "Something changed",
      part: 0.3,
    };
  if (o.isLate)
    return {
      day: w.dayNumber(dayOf(o)),
      title: o.get === "pickup" ? "Not ready yet" : "It has not left yet",
      text: `We asked ${w.shortShop(o.shop.name)}`,
      part: 0.5,
    };
  if (o.giftWaits && o.giftFor)
    return {
      day: w.dayNumber(o.roastOn ?? today),
      title: `Waits for ${friendOf(o)}`,
      text: "We asked where it goes",
      part: 0.1,
    };
  return null;
}

function itGoesWell(o: OrderBrief): Card {
  const { today } = o;
  const isPickup = o.get === "pickup";
  switch (o.status) {
    case "ready":
      return {
        day: w.dayNumber(today),
        title: "Ready to pick up",
        text: o.holdUntil ? `Until ${w.day(o.holdUntil, today)}` : "",
        part: 0.9,
      };
    case "roasted":
      return {
        day: w.dayNumber(dayOf(o)),
        title: isPickup ? `Ready ${dayInWords(dayOf(o), today)}` : "It is being packed",
        text: comes(o),
        part: 0.65,
      };
    case "shipped":
      return onItsWay(o);
    case "expired":
      return { day: w.dayNumber(today), title: "Not picked up", text: "It is still yours", part: 1 };
    default:
      if (o.roastOn) return inARoast(o, o.roastOn);
      return {
        day: w.dayNumber(dayOf(o)),
        title: isPickup ? "Set aside for you" : "Being packed",
        text: comes(o),
        part: 0.4,
      };
  }
}
function onItsWay(o: OrderBrief): Card {
  const { today } = o;
  if (w.comesBack(o))
    return {
      day: w.dayNumber(today),
      title: "Your box is going back",
      text: `To ${w.shortShop(o.shop.name)}`,
      part: 0.5,
    };
  const late = w.lateBox(o);
  if (late)
    return {
      day: w.dayNumber(late.now ?? today),
      title: "Your box is late",
      text: late.now ? `Now ${w.onDay(late.now, today)}` : `It was to come by ${w.day(late.was, today)}`,
      part: 0.8,
    };
  const due = w.comesOn(o) ?? today;
  return {
    day: w.dayNumber(due),
    title: "On its way",
    text: o.box?.expectedOn ? `Arrives ${w.day(due, today)}` : arrives(o),
    part: 0.8,
  };
}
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
  o.status === "cancelled" && !o.isTest && !o.isNewBag && w.daysBetween(on(o, o.placedAt), o.today) < 14;

/** An order that is over: "Mar 29, $26.82", "Feb 22, refunded", "Cancelled. Where is my refund?" */
export const earlierSays = (o: OrderBrief): string =>
  asksForRefund(o)
    ? "Cancelled. Where is my refund?"
    : `${w.monthDay(on(o, o.placedAt), o.today)}, ${howItWent(o)}`;
function howItWent(o: OrderBrief): string {
  if (o.isTest) return "test order";
  if (o.doNotDrink) return w.notToDrink(friendOf(o));
  if (o.status === "cancelled") return "cancelled";
  if (o.status === "refunded") return "refunded";
  if (o.status === "expired") return "not picked up";
  const bags = w.bagsIn(o.coffees);
  if (o.isReplaced)
    return o.moneyInstead ? "refunded" : `${w.newBags(bags)} ${bags === 1 ? "comes" : "come"} instead`;
  // A roast was stopped after they had it.
  if (o.asks) return "please choose";
  if (o.isNewBag) return w.newBags(bags);
  return o.giftFor ? `a gift for ${friendOf(o)}` : w.usd(o.totalCents);
}
