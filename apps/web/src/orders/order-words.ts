import type { Order, OrderBrief } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

// What the page of an order says, from what the server says about it (Web 3.1 to 3.4, 3.40 to 3.43). Nothing here
// decides what is possible: that is `allowed`, `late` and `choice`.

export interface Star {
  /** A few words above the title: where the order is right now. */
  readonly state: string;
  readonly title: string;
  /** The big number of the page is always a day. */
  readonly day: string | null;
  readonly text: string;
}

const on = (o: Order, moment: string): string => w.dayAt(moment, o.shop.timeZone);
const at = (o: Order, moment: string): string => w.time(moment, o.shop.timeZone);
const both = (o: Order, moment: string): string => w.dayAndTime(moment, o.shop.timeZone, o.today);

export const directionsTo = (shop: {
  readonly name: string;
  readonly street: string | null;
  readonly town: string | null;
}): string => w.directions([shop.name, shop.street, shop.town].filter(Boolean).join(", "));

/** Where the order is right now: the top of its page. */
export function starOf(o: Order): Star {
  if (w.isUnsafe(o) && (o.status === "shipped" || (o.gotItAt && !o.isReplaced))) return notToDrink(o);
  if (w.staysInTheShop(o)) return { state: "Stopped", day: null, ...w.stays(o) };
  if (o.gift?.waits && o.status === "placed") return waitsForFriend(o, o.gift);
  switch (o.status) {
    case "draft":
      return { state: "Not paid", title: "This order was not paid", day: null, text: "" };
    case "placed":
    case "scheduled":
    case "roasted":
      if (o.late !== "on_time") return notReady(o);
      if (o.newTime) return newTime(o);
      return o.status === "roasted" ? roasted(o) : o.roastOn ? inARoast(o, o.roastOn) : fromTheShelf(o);
    case "ready":
      return ready(o);
    case "shipped":
      return shipped(o);
    case "fulfilled":
      return o.gotItAt && !w.overWithout(o)
        ? theyHaveIt(o, o.gotItAt)
        : { state: "", title: "", text: "", ...w.overWithout(o), day: null };
    case "expired":
      return notPickedUp(o);
    case "cancelled":
    case "refunded":
      return moneyBack(o, o.status === "cancelled");
  }
}

function notToDrink(o: Order): Star {
  const how = o.get === "pickup" ? "Picked up" : "Delivered";
  return {
    state: o.gotItAt ? `${how} ${w.day(on(o, o.gotItAt), o.today)}` : "On its way",
    title: o.gift ? `Please tell ${w.friendOf(o.gift)} not to drink it` : "Please do not drink this one",
    day: null,
    text: "",
  };
}

/** A gift, and nobody has said where it goes (docs/FLOWS.md, situation 38). */
function waitsForFriend(o: Order, gift: NonNullable<Order["gift"]>): Star {
  const them = w.friendOf(gift);
  const { asked } = gift;
  const roast = o.roastOn ? w.day(o.roastOn, o.today) : "the next roast";
  return {
    state: `A gift for ${them}`,
    title: `We asked ${them} where it goes`,
    day: o.roastOn,
    text: asked
      ? `With an answer by ${both(o, asked.answerBy)} it goes in the roast of ${roast}. Otherwise it waits for the next one. Without an answer by ${w.day(on(o, asked.giveUpAt), o.today)} you get your money back.`
      : "",
  };
}

/** The shop did not press its button in time. The page says so, so nobody drives there for nothing (Web 3.43). */
function notReady(o: Order): Star {
  const shop = w.shortShop(o.shop.name);
  // Its roast day is over, and nobody has said that it is roasted. The promised hour has not come yet.
  const isEarly = o.late === "ask_shop";
  if (o.get === "shipping")
    return {
      state: isEarly ? "Not packed yet" : "A little late",
      title: "It has not left yet",
      // On the day after it should have left, the days that we had named are over, and there is no other one yet.
      day: o.arrives?.from ?? null,
      text: isEarly
        ? `We asked ${shop}, and we email you the moment it leaves.`
        : `${shop} should have given it to the mail by now. We asked them, and we email you the moment it leaves.`,
    };
  const due = o.pickupFrom;
  const when = due ? `${w.when(on(o, due), o.today)}, ${at(o, due)}` : null;
  const planned = when ? `${shop} planned it for ${when}. ` : `${shop} is late with it. `;
  return {
    state: isEarly && when ? `Due ${when}` : "A little late",
    title: "It is not ready yet",
    day: due ? on(o, due) : o.today,
    text: `${isEarly ? `We asked ${shop}` : `${planned}We asked them`}, and we email you the moment it stands on the shelf. Please wait for that before you go.`,
  };
}

/** The shop has said another hour, before the first one was over (App C.9). */
function newTime(o: Order): Star {
  const hour = o.pickupFrom ?? o.now;
  const was = o.newTime?.was;
  return {
    state: `${w.shortShop(o.shop.name)} needs a little longer`,
    title: `Ready ${both(o, hour)}`,
    day: on(o, hour),
    text: `${was ? `Instead of ${both(o, was)}. ` : ""}Please wait for our email before you go. If it is not ready by then, you choose: wait, or all your money back.`,
  };
}

const arrivesText = (o: Order): string =>
  o.arrives
    ? `Arrives ${w.daysInFull(o.arrives.from, o.arrives.until)}. We email you when it leaves.`
    : "We email you when it leaves.";

function fromTheShelf(o: Order): Star {
  const shop = w.shortShop(o.shop.name);
  const from = o.pickupFrom;
  if (o.get === "shipping")
    return {
      state: "From the shelf",
      title: `${shop} packs it for you`,
      day: o.today,
      text: arrivesText(o),
    };
  const expected = from ? `We expect it ${w.when(on(o, from), o.today)}, ${at(o, from)}. ` : "";
  return {
    state: "From the shelf",
    title: `${shop} sets it aside for you`,
    day: o.today,
    text: `${expected}We email you when it is ready. Please wait for that before you go.`,
  };
}

function inARoast(o: Order, roastOn: string): Star {
  const from = o.pickupFrom ? `Pick up from ${both(o, o.pickupFrom)}. ` : "";
  return {
    state: "In the next roast",
    title: roastOn === o.today ? "Roasts today" : `Roasts ${w.longDay(roastOn)}`,
    day: roastOn,
    text: o.get === "pickup" ? `${from}We email you when it is ready.` : arrivesText(o),
  };
}

function roastedWhen(o: Order): string {
  const day = o.roastedOn ?? o.roastOn;
  if (!day) return "Roasted";
  if (day !== o.today) return `Roasted ${w.nearDay(day, o.today)}`;
  return o.roastedAt && at(o, o.roastedAt).endsWith("am") ? "Roasted this morning" : "Roasted today";
}
function roasted(o: Order): Star {
  const state = roastedWhen(o);
  if (o.get === "shipping")
    return {
      state,
      title: o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "It is being packed",
      day: o.arrives?.from ?? o.today,
      text: "It is being packed. We email you when the mail has it.",
    };
  const day = o.pickupFrom ? on(o, o.pickupFrom) : o.today;
  const hint = w.when(day, o.today);
  const isNear = hint === "today" || hint === "tomorrow";
  return {
    state,
    title: `Ready ${isNear ? `${hint}, ${w.longDay(day).split(", ")[1] ?? ""}` : w.longDay(day)}`,
    day,
    text: `${o.pickupFrom ? `From ${at(o, o.pickupFrom)} at ${o.shop.name}. ` : ""}We email you when it stands on the shelf.`,
  };
}

function ready(o: Order): Star {
  const { today } = o;
  const open = w.openNext(o.shop.hours, o.now, o.shop.timeZone, o.shop.closedDays);
  // "Closes earlier today: the power is out" (App C.10).
  const special = o.shop.otherDays.find((d) => d.day === today);
  const says = special?.note ? `${w.shortShop(o.shop.name)} says: “${special.note}” ` : "";
  const text = `${says}At the counter, say your name: ${o.pickup?.name ?? ""}. ${o.isTest ? "" : "It is paid. "}${o.shop.name}, ${o.shop.address}.`;
  const state = !special?.isDifferent
    ? "Ready for pickup"
    : `Ready, and ${w.isShut(special) ? "closed" : "other hours"} today`;
  if (!open) return { state, title: "Ready for you", day: today, text };
  const title = open.now
    ? `Come by until ${w.clock(open.closes)} today`
    : `Come by ${w.when(open.day, today)}, ${w.clock(open.opens)} to ${w.clock(open.closes)}`;
  return { state, title, day: open.day, text };
}

function shipped(o: Order): Star {
  if (o.isReplaced) return { ...w.insteadOfTheBox(o), day: null };
  if (w.comesBack(o)) return goesBack(o);
  const late = w.lateBox(o);
  if (late) return lateBox(o, late);
  const due = w.comesOn(o);
  return {
    state: "On its way",
    title: due ? `Arrives ${w.longDay(due)}` : "Your box is on its way",
    day: due ?? o.today,
    text: newsOf(o) || "The label is printed. The mail tells us when it has the box.",
  };
}
/** What USPS has said last: "Left Chicago on Thu, Apr 22, 9:10 am." */
function newsOf(o: Order): string {
  const { news = null, newsAt = null } = o.box ?? {};
  if (!news) return "";
  return newsAt ? `${news.replace(/[.]$/, "")} on ${both(o, newsAt)}.` : w.withDot(news);
}
function lateBox(o: Order, late: w.LateBox): Star {
  const { today } = o;
  const asks = w.plusDays(late.was, o.promises.lateDays);
  const then = w.lateThen({ ...late, asks, today, bags: w.bagsIn(o.items) });
  const state = w.daysLate(late.days);
  if (!late.now) return { state, title: "Your box is late", day: null, text: `${newsOf(o)} ${then}`.trim() };
  const leftLate = o.box?.leftLate ?? false;
  const why = w.whyLate({ leftLate, was: late.was, today, shop: w.shortShop(o.shop.name) });
  return {
    state,
    title: `Now it arrives ${w.longDay(late.now)}`,
    day: late.now,
    text: `${why}. The coffee is fine, it rests for a week after roasting anyway. ${then}`,
  };
}
function goesBack(o: Order): Star {
  const plan = {
    ship: `${w.shortShop(o.shop.name)} sends it out again the day it is there. We email you.`,
    pick_up: "It waits for you at the shop. We email you the day it is there.",
  };
  const news = o.box?.news ? `USPS says: ${w.withDot(o.box.news)} ` : "";
  return {
    state: "Coming back",
    title: "Your box is going back",
    day: null,
    text: `${news}${o.planned === "ship" || o.planned === "pick_up" ? plan[o.planned] : ""}`.trim(),
  };
}

const bestLine = (o: Order): string => {
  const best = w.firstWithBest(o.items)?.best;
  if (!best) return "";
  return best.from > o.today
    ? `It tastes best from ${w.monthDay(best.from)}, so give it a few days.`
    : `It tastes best until ${w.monthDay(best.until)}.`;
};
function theyHaveIt(o: Order, gotItAt: string): Star {
  const day = on(o, gotItAt);
  const isToday = day === o.today;
  if (o.get === "shipping") {
    const news = o.box?.news ? w.withDot(o.box.news) : "";
    return {
      state: "Delivered",
      title: `Delivered ${isToday ? "today" : w.day(day, o.today)}, ${at(o, gotItAt)}`,
      day,
      text: `${news} ${o.gift ? "" : bestLine(o)}`.trim(),
    };
  }
  const weAsk = w.daysBetween(day, o.today) < 7 ? "In a week we ask you one question." : "";
  return {
    state: "Picked up",
    title: `You picked it up ${isToday ? `at ${at(o, gotItAt)}` : `on ${w.day(day, o.today)}`}`,
    day,
    text: `${bestLine(o)} ${weAsk}`.trim(),
  };
}

function notPickedUp(o: Order): Star {
  const state = `Not picked up by ${o.holdUntil ? w.day(o.holdUntil, o.today) : "the last day"}`;
  const held = `${w.shortShop(o.shop.name)} held it for ${w.count(o.promises.holdDays, "day")}`;
  if (o.keptUntil && o.keptUntil >= o.today)
    return {
      state,
      title: `It is still yours until ${w.monthDay(o.keptUntil)}`,
      day: o.keptUntil,
      text: `${held}, so there is no refund. The bag is still there: come by, or have it shipped once.`,
    };
  return {
    state,
    title: "The bag is gone",
    day: null,
    text: `${held} and kept it for one more week. Coffee does not keep, so it was given away.`,
  };
}

function moneyBack(o: Order, isCancelled: boolean): Star {
  const back = o.refunds.filter((r) => r.status !== "failed").reduce((n, r) => n + r.amountCents, 0);
  const title =
    back > 0
      ? `${w.usd(back)} is on its way back`
      : isCancelled
        ? "This order was cancelled"
        : "Your money went back";
  return { state: isCancelled ? "Cancelled" : "Refunded", title, day: null, text: "" };
}

export const stepsOf = (o: Order): readonly w.OrderStep[] => w.orderSteps(o, "We email you");

export interface Pill {
  readonly text: string;
  readonly tone?: "good" | "bad" | "look" | "on";
}
/** One order in the list (Web 3.7). */
export function pillOf(o: OrderBrief): Pill {
  if (o.doNotDrink)
    return { text: w.sentence(w.notToDrink(o.giftFor ? w.friendOf({ to: o.giftFor }) : null)), tone: "bad" };
  if (o.asks) return { text: "Please choose", tone: "look" };
  if (o.isReplaced) return { text: o.moneyInstead ? "Refunded" : w.comesInstead(w.bagsIn(o.coffees)) };
  if (o.isLate) return { text: o.get === "pickup" ? "Not ready yet" : "It has not left yet", tone: "look" };
  if (o.giftWaits && o.giftFor && o.status === "placed")
    return { text: `Waits for ${w.friendOf({ to: o.giftFor })}`, tone: "look" };
  switch (o.status) {
    case "ready":
      return { text: "Ready for pickup", tone: "on" };
    case "roasted":
      return { text: o.get === "pickup" ? "Roasted, almost ready" : "Roasted, being packed", tone: "on" };
    case "shipped": {
      if (w.comesBack(o)) return { text: "Going back to the shop", tone: "look" };
      const late = w.lateBox(o);
      if (late)
        return {
          text: late.now ? `Late, now ${w.day(late.now, o.today)}` : "Your box is late",
          tone: "look",
        };
      const due = o.box?.expectedOn ? w.comesOn(o) : null;
      const days = due ? w.day(due, o.today) : o.arrives && w.days(o.arrives.from, o.arrives.until);
      return { text: days ? `On its way, ${days}` : "On its way", tone: "on" };
    }
    case "fulfilled": {
      if (o.get === "pickup") return { text: "Picked up" };
      const day = o.gotItAt ? w.dayAt(o.gotItAt, o.shop.timeZone) : null;
      return {
        text: day && w.daysBetween(day, o.today) < 14 ? `Delivered ${w.day(day, o.today)}` : "Delivered",
      };
    }
    case "expired":
      return { text: "Not picked up", tone: "look" };
    case "cancelled":
      return { text: "Cancelled" };
    case "refunded":
      return { text: "Refunded", tone: "look" };
    default:
      return { text: o.roastOn ? `Roasts ${w.day(o.roastOn, o.today)}` : "Being set aside", tone: "on" };
  }
}

/** "Colombia Pink Bourbon, 2 bags", or the names of all coffees. */
export const coffeesOf = (
  coffees: readonly { readonly name: string; readonly quantity: number }[],
): string => {
  const all = w.eachCoffee(coffees);
  const [first] = all;
  if (all.length === 1 && first)
    return first.quantity > 1 ? `${first.name}, ${w.count(first.quantity, "bag")}` : first.name;
  return w.list(all.map((c) => c.name));
};
