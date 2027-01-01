import type { Order, OrderBrief, OrderNow, OrderPlace } from "@eightblocks/contracts";
import { ASK_AFTER_DAYS, KEEP_AFTER_HOLD_DAYS } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";

// What the page of an order says, and its line in the list (Web 3.1 to 3.4, 3.7, 3.40 to 3.43): one text for each situation.

export interface Star {
  /** A few words above the title: where the order is right now. */
  readonly state: string;
  readonly title: string;
  /** The big number of the page is always a day. */
  readonly day: string | null;
  readonly text: string;
}

type In<Is extends OrderNow["is"]> = Extract<OrderNow, { readonly is: Is }>;

const on = (o: Order, moment: string): string => w.dayAt(moment, o.shop.timeZone);
const at = (o: Order, moment: string): string => w.time(moment, o.shop.timeZone);
const both = (o: Order, moment: string): string => w.dayAndTime(moment, o.shop.timeZone, o.today);

export const directionsTo = (shop: {
  readonly name: string;
  readonly street: string | null;
  readonly town: string | null;
}): string => w.directions([shop.name, shop.street, shop.town].filter(Boolean).join(", "));

const plain = ({ state, title, text }: Omit<Star, "day">): Star => ({ state, title, day: null, text });

/** Where the order is right now: the top of its page. */
const STAR: w.Says<OrderNow, [Order], Star> = {
  // That one is told with what comes in its place.
  do_not_drink: ({ place }, o) =>
    place.is === "left_all_the_same" ? w.say(STAR, place, o) : notToDrink(place, o),
  // What we ask stands below.
  asks: (now, o) => w.say(STAR, now.meanwhile, o),
  not_ready: (now, o) => notReady(o, now.isEarly),
  new_time: newTime,
  waits_for_address: (_, o) => waitsForFriend(o),
  from_the_shelf: (_, o) => fromTheShelf(o),
  in_a_roast: (now, o) => inARoast(o, now.on),
  roasted: (_, o) => roasted(o),
  came_back: (_, o) => roasted(o),
  ready: (_, o) => ready(o),
  stays_in_shop: (now, o) => plain(w.stays(now, o)),
  on_its_way: onItsWay,
  late_in_the_mail: lateBox,
  goes_back: goesBack,
  given_up: (now) => plain(w.givenUp(now)),
  with_them: (now, o) => (now.at ? theyHaveIt(o, now.at) : plain(w.TASTED)),
  never_had_it: (now, o) => plain(w.neverHadIt(now, o)),
  left_all_the_same: (now, o) => plain(w.leftAllTheSame(now, o)),
  still_there: (now, o) => ({
    state: notPickedUp(o),
    title: `It is still yours until ${w.monthDay(now.until)}`,
    day: now.until,
    text: `${held(o)}, so there is no refund. The bag is still there: come by, or have it shipped once.`,
  }),
  given_away: (_, o) => ({
    state: notPickedUp(o),
    title: "The bag is gone",
    day: null,
    text: `${held(o)} and kept it for ${w.numberWord(KEEP_AFTER_HOLD_DAYS)} more days. Coffee does not keep, so it was given away.`,
  }),
  cancelled: (_, o) => moneyBack(o, "Cancelled", "This order was cancelled"),
  refunded: (_, o) => moneyBack(o, "Refunded", "Your money went back"),
};
export const starOf = (o: Order): Star => w.say(STAR, o.state, o);

function notToDrink(place: OrderPlace, o: Order): Star {
  const how = o.get === "pickup" ? "Picked up" : "Delivered";
  const isThere = place.is === "with_them" || o.gotItAt !== null;
  return {
    state: isThere ? `${how}${o.gotItAt ? ` ${w.day(on(o, o.gotItAt), o.today)}` : ""}` : "On its way",
    title: o.gift ? `Please tell ${w.friendOf(o.gift)} not to drink it` : "Please do not drink this one",
    day: null,
    text: "",
  };
}

/** A gift, and nobody has said where it goes (docs/FLOWS.md, situation 38). */
function waitsForFriend(o: Order): Star {
  const them = w.friendOf(o.gift);
  const asked = o.gift?.asked;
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
function notReady(o: Order, isEarly: boolean): Star {
  const shop = w.shortShop(o.shop.name);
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
function newTime({ was }: In<"new_time">, o: Order): Star {
  const hour = o.pickupFrom ?? o.now;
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

function onItsWay({ due }: In<"on_its_way">, o: Order): Star {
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
function lateBox(late: In<"late_in_the_mail">, o: Order): Star {
  const { today } = o;
  const then = w.lateThen({ now: late.now, asks: late.chooseFrom, today, bags: w.bagsIn(o.items) });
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
function goesBack({ wants }: In<"goes_back">, o: Order): Star {
  const plan = {
    ship: `${w.shortShop(o.shop.name)} sends it out again the day it is there. We email you.`,
    pick_up: "It waits for you at the shop. We email you the day it is there.",
  };
  const news = o.box?.news ? `USPS says: ${w.withDot(o.box.news)} ` : "";
  return {
    state: "Coming back",
    title: "Your box is going back",
    day: null,
    text: `${news}${wants ? plan[wants] : ""}`.trim(),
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
  const weAsk =
    w.daysBetween(day, o.today) < ASK_AFTER_DAYS
      ? `In ${w.span(ASK_AFTER_DAYS)} we ask you one question.`
      : "";
  return {
    state: "Picked up",
    title: `You picked it up ${isToday ? `at ${at(o, gotItAt)}` : `on ${w.day(day, o.today)}`}`,
    day,
    text: `${bestLine(o)} ${weAsk}`.trim(),
  };
}

const notPickedUp = (o: Order): string =>
  `Not picked up by ${o.holdUntil ? w.day(o.holdUntil, o.today) : "the last day"}`;
const held = (o: Order): string =>
  `${w.shortShop(o.shop.name)} held it for ${w.count(o.promises.holdDays, "day")}`;

function moneyBack(o: Order, state: string, title: string): Star {
  const { cents } = w.backOnCard(o.refunds);
  return plain({ state, title: cents > 0 ? `${w.usd(cents)} is on its way back` : title, text: "" });
}

export const stepsOf = (o: Order): readonly w.OrderStep[] => w.orderSteps(o, "We email you");

export interface Pill {
  readonly text: string;
  readonly tone?: "good" | "bad" | "look" | "on";
}
const CHOOSE: Pill = { text: "Please choose", tone: "look" };
const friendOf = (o: OrderBrief): string | null => (o.giftFor ? w.friendOf({ to: o.giftFor }) : null);
const notPickedUpYet: Pill = { text: "Not picked up", tone: "look" };
const instead = (now: In<"given_up" | "never_had_it" | "left_all_the_same">): Pill => ({
  text: now.instead === "money" ? "Refunded" : w.comesInstead(now.bags),
});

const PILL: w.Says<OrderNow, [OrderBrief], Pill> = {
  do_not_drink: (_, o) => ({ text: w.sentence(w.notToDrink(friendOf(o))), tone: "bad" }),
  asks: () => CHOOSE,
  not_ready: (_, o) => ({ text: o.get === "pickup" ? "Not ready yet" : "It has not left yet", tone: "look" }),
  new_time: (now, o) => w.say(PILL, now.place, o),
  waits_for_address: (_, o) => ({ text: `Waits for ${friendOf(o)}`, tone: "look" }),
  from_the_shelf: () => ({ text: "Being set aside", tone: "on" }),
  in_a_roast: (now, o) => ({ text: `Roasts ${w.day(now.on, o.today)}`, tone: "on" }),
  roasted: (_, o) => ({
    text: o.get === "pickup" ? "Roasted, almost ready" : "Roasted, being packed",
    tone: "on",
  }),
  came_back: (_, o) => PILL.roasted({ is: "roasted" }, o),
  ready: () => ({ text: "Ready for pickup", tone: "on" }),
  stays_in_shop: (now) => (now.isTold ? CHOOSE : { text: "It stays in the shop", tone: "look" }),
  on_its_way: (now, o) => {
    const named = now.isNamed && now.due ? w.day(now.due, o.today) : null;
    const days = named ?? (o.arrives && w.days(o.arrives.from, o.arrives.until));
    return { text: days ? `On its way, ${days}` : "On its way", tone: "on" };
  },
  late_in_the_mail: (now, o) => ({
    text: now.now ? `Late, now ${w.day(now.now, o.today)}` : "Your box is late",
    tone: "look",
  }),
  goes_back: () => ({ text: "Going back to the shop", tone: "look" }),
  given_up: instead,
  with_them: (now, o) => {
    if (o.get === "pickup") return { text: "Picked up" };
    const day = now.at ? w.dayAt(now.at, o.shop.timeZone) : null;
    return {
      text: day && w.daysBetween(day, o.today) < 14 ? `Delivered ${w.day(day, o.today)}` : "Delivered",
    };
  },
  never_had_it: instead,
  left_all_the_same: instead,
  still_there: () => notPickedUpYet,
  given_away: () => notPickedUpYet,
  cancelled: () => ({ text: "Cancelled" }),
  refunded: () => ({ text: "Refunded", tone: "look" }),
};
/** One order in the list (Web 3.7). */
export const pillOf = (o: OrderBrief): Pill => w.say(PILL, o.state, o);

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
