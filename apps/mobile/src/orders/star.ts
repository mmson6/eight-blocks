import type { Order } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { dayInWords, zoneOf } from "./words";

// The top of an order's page: where it is right now, from what the server says (App 5.4 to 5.17, 5.45). Nothing here decides what is possible:
// that is `allowed`, `late` and `choice`.

export interface Star {
  /** Above everything: where the order is right now. */
  readonly over: string;
  /** Either the number of a day, as large as the page allows, or a sentence. */
  readonly day?: string | undefined;
  readonly title?: string;
  /** Beside the bag. */
  readonly aside?: { readonly title: string; readonly text: string } | undefined;
  /** Below the picture, where it needs explaining. */
  readonly text?: string | undefined;
}
type Choice = NonNullable<Order["choice"]>;

const on = (o: Order, moment: string): string => w.dayAt(moment, zoneOf(o));
const at = (o: Order, moment: string): string => w.time(moment, zoneOf(o));
const both = (o: Order, moment: string): string => w.dayAndTime(moment, zoneOf(o), o.today);
const shopOf = (o: Order): string => w.shortShop(o.shop.name);

/** `isComing`: on a day between the first and the last one they have said that they come today. */
export function starOf(o: Order, isComing = false): Star {
  if (w.isUnsafe(o) && (o.status === "shipped" || (o.gotItAt && !o.isReplaced))) return notToDrink(o);
  if (w.staysInTheShop(o)) {
    const { title, text } = w.stays(o);
    return { over: "Stopped", title: `${title}.`, text };
  }
  if (o.gift?.waits && o.status === "placed") return waitsForFriend(o, o.gift);
  switch (o.status) {
    case "draft":
      return { over: o.number, title: "This order was not paid." };
    case "placed":
    case "scheduled":
    case "roasted":
      if (o.late !== "on_time") return notReady(o);
      if (o.newTime) return newTime(o);
      return o.status === "roasted" ? roasted(o) : o.roastOn ? inARoast(o, o.roastOn) : fromTheShelf(o);
    case "ready":
      return ready(o, isComing);
    case "shipped":
      return shipped(o);
    case "fulfilled":
      return o.gotItAt && !w.overWithout(o) ? theyHaveIt(o, o.gotItAt) : theyNeverHadIt(o);
    case "expired":
      return notPickedUp(o);
    case "cancelled":
      return { over: "Cancelled", title: "This order was cancelled." };
    case "refunded":
      return { over: "Refunded", title: "Your money went back." };
  }
}

function notToDrink(o: Order): Star {
  const how = o.get === "pickup" ? "Picked up" : "Delivered";
  return {
    over: o.gotItAt ? `${how} ${w.day(on(o, o.gotItAt), o.today)}` : "On its way",
    title: o.gift ? `Please tell ${w.friendOf(o.gift)} not to drink it.` : "Please do not drink this one.",
  };
}

function waitsForFriend(o: Order, gift: NonNullable<Order["gift"]>): Star {
  const them = w.friendOf(gift);
  const { asked } = gift;
  const roast = o.roastOn ? w.day(o.roastOn, o.today) : "the next day";
  return {
    over: `A gift for ${them}`,
    ...(o.roastOn
      ? { day: w.dayNumber(o.roastOn), aside: { title: `We asked ${them}`, text: "Where it goes" } }
      : { title: `We asked ${them} where it goes.` }),
    text: asked
      ? `With an answer by ${both(o, asked.answerBy)} it goes in the roast of ${roast}. Otherwise it waits for the next one. Without an answer by ${w.day(on(o, asked.giveUpAt), o.today)} you get your money back.`
      : undefined,
  };
}

/** The shop did not press its button in time. The page says so, so nobody drives there for nothing (App 5.45). */
function notReady(o: Order): Star {
  const shop = shopOf(o);
  const aside = { title: "Not ready yet", text: `We asked ${shop}` };
  if (o.get === "pickup") {
    const due = o.pickupFrom;
    return {
      over: due ? `Due ${w.when(on(o, due), o.today)}, ${at(o, due)}` : "A little late",
      day: w.dayNumber(due ? on(o, due) : o.today),
      aside,
      text: "You get a notice the moment it stands on the shelf. Please wait for that before you go.",
    };
  }
  // On the day after it should have left, the days that we had named are over, and there is no other one yet.
  if (!o.arrives)
    return {
      over: "A little late",
      title: "It has not left yet.",
      text: `${shop} should have given it to the mail by now. We asked them, and you get a notice the moment it leaves.`,
    };
  return {
    // Its roast day is over, and nobody has said that it is roasted. The promised hour has not come yet.
    over: o.late === "ask_shop" ? "Not packed yet" : "A little late",
    day: w.dayNumber(o.arrives.from),
    aside: { ...aside, title: "It has not left yet" },
    text: "You get a notice the moment it leaves.",
  };
}

/** The shop has said another hour, before the first one was over (App C.9). */
function newTime(o: Order): Star {
  const ready = o.pickupFrom ?? o.now;
  const day = on(o, ready);
  const was = o.newTime?.was ?? null;
  const said = dayInWords(day, o.today);
  return {
    over: `${shopOf(o)} needs a little longer`,
    title: day === o.today ? `Ready at ${at(o, ready)}.` : `Ready ${said}, ${at(o, ready)}.`,
    aside: {
      title: w.sentence(said),
      text: was ? `Instead of ${on(o, was) === day ? at(o, was) : both(o, was)}` : "",
    },
  };
}

const arrives = (o: Order): string => (o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "");
const comes = (o: Order): string =>
  o.get === "shipping" ? arrives(o) : o.pickupFrom ? `Pick up from ${both(o, o.pickupFrom)}` : "";

function fromTheShelf(o: Order): Star {
  const isPickup = o.get === "pickup";
  return {
    over: "From the shelf",
    day: w.dayNumber(o.pickupFrom ? on(o, o.pickupFrom) : (o.arrives?.from ?? o.today)),
    aside: { title: isPickup ? "Set aside for you" : "Being packed", text: comes(o) },
    text: isPickup ? "You get a notice when it is ready. Please wait for that before you go." : undefined,
  };
}

const inARoast = (o: Order, roastOn: string): Star => ({
  over: "In the next roast",
  day: w.dayNumber(roastOn),
  aside: { title: `Roasts ${dayInWords(roastOn, o.today)}`, text: comes(o) },
});

function roastedWhen(o: Order): string {
  const day = o.roastedOn ?? o.roastOn;
  if (!day) return "Roasted";
  if (day !== o.today) return `Roasted ${w.nearDay(day, o.today)}`;
  if (!o.roastedAt) return "Roasted today";
  const time = at(o, o.roastedAt);
  return time.endsWith("am")
    ? `Roasted at ${time.replace(" am", "")} this morning`
    : `Roasted at ${time} today`;
}
function roasted(o: Order): Star {
  const over = roastedWhen(o);
  if (o.get === "shipping")
    return {
      over,
      day: w.dayNumber(o.arrives?.from ?? o.today),
      aside: { title: "It is being packed", text: arrives(o) || "You get a notice when it leaves" },
    };
  const ready = o.pickupFrom ? on(o, o.pickupFrom) : o.today;
  const rests = ready !== o.today && o.roastedOn === o.today ? "It rests overnight. " : "";
  return {
    over,
    day: w.dayNumber(ready),
    aside: {
      title: `Ready ${dayInWords(ready, o.today)}`,
      text: o.pickupFrom
        ? `${rests}Pick up from ${at(o, o.pickupFrom)}`
        : "You get a notice when it is ready",
    },
  };
}

/** Today is not like the other days: the power is out, or it is December 24 (App C.10). */
export const otherHours = (o: Order): Order["shop"]["otherDays"][number] | null =>
  o.shop.otherDays.find((d) => d.day === o.today) ?? null;
export const isLastDay = (o: Order): boolean => o.holdUntil !== null && o.holdUntil <= o.today;
/** Neither the first day nor the last one. Then it is not on the lock screen by itself (App C.7). */
export const isBetween = (o: Order): boolean =>
  o.status === "ready" && !isLastDay(o) && o.readyAt !== null && on(o, o.readyAt) < o.today;

function readySince(o: Order): string {
  if (isLastDay(o)) return "Last day";
  const other = otherHours(o);
  if (other?.isDifferent) return w.isShut(other) ? "Closed today" : "Other hours today";
  if (!o.readyAt) return "Ready for pickup";
  const day = on(o, o.readyAt);
  return `Ready since ${day === o.today ? at(o, o.readyAt) : w.day(day, o.today)}`;
}
function ready(o: Order, isComing: boolean): Star {
  const over = readySince(o);
  const open = w.openNext(o.shop.hours, o.now, zoneOf(o), o.shop.closedDays);
  const waits = isBetween(o) && o.holdUntil && !isComing ? `It waits until ${w.dateName(o.holdUntil)}.` : "";
  const text = o.shop.street ?? o.shop.address;
  if (!open)
    return waits
      ? { over, title: waits, aside: { title: "", text } }
      : { over, title: "It is ready for you." };
  const day = dayInWords(open.day, o.today);
  const [opens, closes] = [w.clock(open.opens), w.clock(open.closes)];
  if (waits)
    return {
      over,
      title: waits,
      aside: { title: open.now ? `Open until ${closes}` : `Open ${day} from ${opens}`, text },
    };
  if (isLastDay(o) && open.day === o.today)
    return {
      over,
      title: `Held until ${closes} today.`,
      aside: { title: "", text: "After that there is no refund" },
    };
  return { over, title: open.now ? `Come by until ${closes}.` : `Come by ${day}, ${opens} to ${closes}.` };
}

function shipped(o: Order): Star {
  if (o.isReplaced) {
    const { state, title, text } = w.insteadOfTheBox(o);
    return { over: state, title: `${title}.`, text };
  }
  if (w.comesBack(o)) return goesBack(o);
  const late = w.lateBox(o);
  if (late) return lateBox(o, late);
  const due = w.comesOn(o);
  return {
    over: "On its way",
    day: w.dayNumber(due ?? o.today),
    aside: {
      title: due ? `Arrives ${dayInWords(due, o.today)}` : "On its way",
      text: newsOf(o) || "The label is printed. USPS tells us when it has the box",
    },
  };
}
/** What USPS has said last, without a dot. */
function newsOf(o: Order): string {
  const { news = null, newsAt = null } = o.box ?? {};
  const says = news?.replace(/[.]$/, "") ?? "";
  return says && newsAt ? `${says}, ${both(o, newsAt)}` : says;
}
const isBack = (o: Order): string =>
  o.box?.status === "returned" ? "Your box is back." : "Your box is going back.";
function goesBack(o: Order): Star {
  const shop = shopOf(o);
  const plan = {
    ship: `${shop} sends it out again the day it is there. You get a notice.`,
    pick_up: "It waits for you at the shop. You get a notice the day it is there.",
  };
  return {
    over: "USPS could not deliver it",
    title: isBack(o),
    aside: { title: `At ${shop}`, text: o.box?.news ?? "" },
    text: o.planned === "ship" || o.planned === "pick_up" ? plan[o.planned] : undefined,
  };
}
const lastSeen = (o: Order): string =>
  o.box?.newsAt
    ? `USPS last saw it on ${w.day(on(o, o.box.newsAt), o.today)}${o.box.news ? `: ${o.box.news.replace(/[.]$/, "")}` : ""}. `
    : "USPS has not told us where it is. ";
function lateBox(o: Order, late: w.LateBox): Star {
  const { today } = o;
  // From this day on they choose. Whoever waits all the same is asked again a few days later.
  const asks = w.plusDays(late.was, o.promises.lateDays);
  const isFine = today < asks ? "The coffee is fine. It rests for a week after roasting anyway. " : "";
  const then = `${isFine}${w.lateThen({ ...late, asks, today, bags: w.bagsIn(o.items) })}`;
  const over = w.daysLate(late.days);
  if (!late.now) return { over, title: "Your box is late.", text: `${lastSeen(o)}${then}` };
  const was = w.onDay(late.was, today);
  const [who, why] = o.box?.leftLate
    ? [`We had said ${was}`, `${shopOf(o)} gave it to the mail later than planned. `]
    : [`USPS moved it from ${was}`, ""];
  return {
    over,
    day: w.dayNumber(late.now),
    aside: { title: `Now ${dayInWords(late.now, today)}`, text: who },
    text: `${why}${then}`,
  };
}

function theyNeverHadIt(o: Order): Star {
  const { state, title, text } = w.overWithout(o) ?? { state: "", title: "", text: "" };
  return { over: state, title: `${title}.`, text };
}
function bestDays(o: Order): Star["aside"] {
  const best = w.firstWithBest(o.items)?.best;
  if (!best) return undefined;
  if (best.from <= o.today) return { title: `Best until ${w.monthDay(best.until)}`, text: "" };
  const n = w.daysBetween(o.today, best.from);
  return {
    title: `Best from ${w.monthDay(best.from)}`,
    text: `Give it ${n === 1 ? "a day" : `${w.numberWord(n)} days`} to settle`,
  };
}
function theyHaveIt(o: Order, gotItAt: string): Star {
  const day = on(o, gotItAt);
  const isToday = day === o.today;
  const when = isToday ? at(o, gotItAt) : `${w.day(day, o.today)}, ${at(o, gotItAt)}`;
  if (o.get === "shipping") {
    const bags = w.bagsTheyHave(o);
    return {
      over: `Delivered ${when}`,
      title: `${bags === 1 ? "One bag" : `${w.sentence(w.numberWord(bags))} bags`} at ${o.gift ? `${w.friendOf(o.gift)}’s` : "your"} door.`,
      aside: o.gift ? undefined : bestDays(o),
    };
  }
  if (!isToday) return { over: `Picked up ${when}`, title: "It is on your shelf now.", aside: bestDays(o) };
  const name = w.firstName(o.pickup?.name ?? "") || "all of it";
  return {
    over: `Handed over at ${when}`,
    title: o.gift ? "It is picked up." : `Enjoy it, ${name}.`,
    aside: bestDays(o),
  };
}

function notPickedUp(o: Order): Star {
  const over = o.holdUntil ? `Held until ${w.day(o.holdUntil, o.today)}` : "Not picked up";
  const held = `${shopOf(o)} held it for ${w.count(o.promises.holdDays, "day")}`;
  if (o.keptUntil && o.keptUntil >= o.today)
    return {
      over,
      title: "It was not picked up.",
      aside: {
        title: `Still yours until ${w.monthDay(o.keptUntil)}`,
        text: "Come by, or have it shipped once",
      },
      text: `${held}, so there is no refund. The bag is still there. You can come for it, or have it shipped once for the postage.`,
    };
  return {
    over,
    title: "The bag is gone.",
    text: `${held} and kept it for one more week. Coffee does not keep, so it was given away.`,
  };
}

// ---- Something changed after paying: the top says what, and the page below asks (App 5.22, 5.31, 5.32) ----

export function choiceStar(o: Order): Star {
  const c = o.choice;
  switch (c?.kind) {
    case "moved":
      return itsRoastMoved(o, c);
    case "cannot_make":
      return nobodyCanMakeIt(o, c);
    case "returned":
      return itCameBack(o, c);
    case "late":
      return itDoesNotCome(o);
    case "shop_closed":
      return {
        over: "Closed, or not ready?",
        title: "Sorry, this is not on you.",
        text: `We told ${shopOf(o)} right away${c.holdUntil ? `, and your bag waits longer, until ${w.day(c.holdUntil, o.today)}` : ""}.`,
      };
    default:
      return starOf(o);
  }
}

function itsRoastMoved(o: Order, c: Choice): Star {
  const { today } = o;
  const day = c.roastOn ?? o.roastOn ?? today;
  const moved = o.items.filter((i) => c.coffees.includes(i.name));
  const later = c.wasOn ? w.daysBetween(c.wasOn, day) : 0;
  const now = w.roastsNow({
    moved: moved.map((i) => w.shortCoffee(i.name)),
    isAll: moved.length === o.items.length,
    on: day,
    today,
    timeZone: zoneOf(o),
    ready: o.get === "pickup" ? c.pickupFrom : null,
    arrives: o.get === "shipping" ? o.arrives : null,
  });
  const ask =
    c.withoutAnswer === "refund"
      ? "It moved for the second time, so please tell us."
      : "You do not have to do anything.";
  return {
    over: `New date from ${shopOf(o)}`,
    day: w.dayNumber(day),
    aside: {
      title: `Now ${w.weekdayName(day)}`,
      text:
        later > 0
          ? `${w.sentence(w.numberWord(later))} ${later === 1 ? "day" : "days"} later than planned`
          : "",
    },
    text: [c.shopSays, now, ask].filter(Boolean).join(" "),
  };
}

function nobodyCanMakeIt(o: Order, c: Choice): Star {
  const { today } = o;
  const what = c.isPart ? `Your ${w.list(c.coffees.map(w.shortCoffee))}` : "It";
  // The green coffee is late, and the shop says so days before.
  const missed = o.roastOn && o.roastOn > today ? "will miss" : "missed";
  const then = c.isPart
    ? "you get the money for it back, and the rest of your order comes as planned."
    : "we refund you in full.";
  return {
    over: `From ${o.shop.name}`,
    title:
      o.roastOn && !c.isGone
        ? `${what} ${missed} ${c.isPart ? "the roast" : w.roastOf(o.roastOn, today)}.`
        : `${what} ${c.isPart && c.coffees.length > 1 ? "are" : "is"} not there anymore.`,
    text: `${c.shopSays ? `${c.shopSays} ` : ""}Pick what works for you. If you do nothing by ${both(o, c.answerBy)}, ${then}`,
  };
}

function itCameBack(o: Order, c: Choice): Star {
  const says = c.note ? `USPS says: ${c.note.replace(/[.]$/, "")}. ` : "";
  const why =
    c.fault === "carrier"
      ? "The address was right, so this was USPS and not you."
      : "If the address was right, it was USPS. Then we send it again for free, or you get your money back.";
  return {
    over: "USPS could not deliver it",
    title: isBack(o),
    aside: { title: `At ${shopOf(o)}`, text: "" },
    text: `${says}Your coffee is fine. ${why}`,
  };
}

function itDoesNotCome(o: Order): Star {
  if (w.comesBack(o))
    return {
      over: "Lost on its way back",
      title: `Your box did not get back to ${shopOf(o)}.`,
      text: `${lastSeen(o)}We count it as lost, and you do not have to wait any longer.`,
    };
  const late = w.lateBox(o);
  return {
    over: w.daysLate(late?.days ?? o.promises.lateDays),
    title: "Your box is late.",
    text: `${lastSeen(o)}${w.lateAsk(late?.now ?? null, o.today)}`,
  };
}
