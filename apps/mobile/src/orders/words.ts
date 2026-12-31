import type { Order, OrderBrief } from "@eightblocks/contracts";
import type { Step } from "@eightblocks/phone/kit/timeline";
import * as w from "@eightblocks/words";

// What the app says about an order, from what the server says (App 5.4 to 5.17, 5.45). Nothing here decides what is possible: that is
// `allowed`, `late` and `choice`.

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

export const zoneOf = (o: Order): string => o.shop.timeZone;
const on = (o: Order, moment: string): string => w.dayAt(moment, zoneOf(o));
const at = (o: Order, moment: string): string => w.time(moment, zoneOf(o));

/** The first name of whoever gets it. */
export const friendOf = (gift: { readonly to: string }): string => w.firstName(gift.to) || "your friend";
export const cardOf = (card: string | null): string => card ?? "your card";
export const toCard = (card: string | null): string => (card ? `to ${card}` : "to your card");
/** "Blue Door Roasters, EB-1042" */
export const nameOf = (o: Pick<Order, "shop" | "number">): string => `${o.shop.name}, ${o.number}`;

/** "Guji Hambela", "2 Pink Bourbon", "Guji Hambela and Rwanda Nyamasheke" */
export const coffeesOf = (
  coffees: readonly { readonly name: string; readonly quantity: number }[],
): string => {
  const all = w.eachCoffee(coffees);
  const [first] = all;
  if (all.length === 1 && first)
    return first.quantity > 1 ? `${first.quantity} ${w.shortCoffee(first.name)}` : w.shortCoffee(first.name);
  return w.list(all.map((c) => w.shortCoffee(c.name)));
};
/** "Your Guji Hambela". Not only its first word: that works for Guji, and not for Pink Bourbon. */
export const theCoffee = (o: Pick<Order, "items">): string => {
  const [first, another] = w.eachCoffee(o.items);
  return first && !another ? w.shortCoffee(first.name) : "coffee";
};

/** At the counter: whoever stands there must not ring it up a second time. */
export const paidLine = (o: Pick<Order, "isTest" | "number">): string =>
  o.isTest ? `A test order. ${o.number}` : `Paid. ${o.number}`;

/** "At the end of the bar." and what comes after it: the words of the shop for whoever picks up (Web 8.7). */
export function whereToStand(
  o: Pick<Order, "shop">,
): { readonly title: string; readonly text: string } | null {
  const note = o.shop.pickupNote?.trim();
  if (!note) return null;
  const [title = note] = /^.+?[.!?](?=\s)/s.exec(note) ?? [];
  return { title, text: note.slice(title.length).trim() };
}

/** "Tuesday", and with a date once it is further away. */
const dayInWords = (day: string, today: string): string => {
  const said = w.when(day, today);
  return said === "today" || said === "tomorrow" ? said : w.weekdayName(day);
};
const settle = (o: Order): string => {
  const best = w.firstWithBest(o.items)?.best;
  if (!best || best.from <= o.today) return "";
  const n = w.daysBetween(o.today, best.from);
  return `Give it ${n === 1 ? "a day" : `${w.numberWord(n)} days`} to settle`;
};

/** What goes home with them. A bag of a stopped roast stays in the shop. */
export const bagsThere = (o: Pick<Order, "items">): Order["items"] => o.items.filter((i) => !i.stopped);
/** The color and the bag of an order are those of its first coffee, or of the first one that they still get. */
export const lookOf = (o: Pick<Order, "items">): Order["items"][number]["look"] =>
  (bagsThere(o)[0] ?? o.items[0])?.look ?? { color: "straw", bag: null };

/** A roast that nobody should drink. It goes before everything else that stands on the page. */
export const isUnsafe = (o: Order): boolean =>
  o.stops.some((s) => s.kind === "safety" && !s.fineAgain && !s.stayed);

/** `isComing`: on a day between the first and the last one they have said that they come today. */
export function starOf(o: Order, isComing = false): Star {
  const { today } = o;
  const shop = w.shortShop(o.shop.name);
  if (isUnsafe(o) && (o.status === "shipped" || (o.gotItAt && !o.isReplaced)))
    return {
      over: o.gotItAt
        ? `${o.get === "pickup" ? "Picked up" : "Delivered"} ${w.day(on(o, o.gotItAt), today)}`
        : "On its way",
      title: o.gift ? `Please tell ${friendOf(o.gift)} not to drink it.` : "Please do not drink this one.",
    };
  if (w.staysInTheShop(o)) {
    const { title, text } = w.stays(o);
    return { over: "Stopped", title: `${title}.`, text };
  }
  if (o.gift?.waits && o.status === "placed") return waitsForFriend(o, o.gift);
  switch (o.status) {
    case "draft":
      return { over: o.number, title: "This order was not paid." };

    case "placed":
    case "scheduled": {
      if (o.late !== "on_time") return notReady(o);
      if (o.newTime) return newTime(o);
      const pickup = o.pickupFrom ? `Pick up from ${w.dayAndTime(o.pickupFrom, zoneOf(o), today)}` : "";
      const arrives = o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "";
      if (o.roastOn === null)
        return {
          over: "From the shelf",
          day: w.dayNumber(o.pickupFrom ? on(o, o.pickupFrom) : (o.arrives?.from ?? today)),
          aside: {
            title: o.get === "pickup" ? "Set aside for you" : "Being packed",
            text: o.get === "pickup" ? pickup : arrives,
          },
          text:
            o.get === "pickup"
              ? "You get a notice when it is ready. Please wait for that before you go."
              : undefined,
        };
      return {
        over: "In the next roast",
        day: w.dayNumber(o.roastOn),
        aside: {
          title: o.roastOn === today ? "Roasts today" : `Roasts ${dayInWords(o.roastOn, today)}`,
          text: o.get === "pickup" ? pickup : arrives,
        },
      };
    }

    case "roasted": {
      if (o.late !== "on_time") return notReady(o);
      if (o.newTime) return newTime(o);
      const over = roastedWhen(o);
      if (o.get === "shipping")
        return {
          over,
          day: w.dayNumber(o.arrives?.from ?? today),
          aside: {
            title: "It is being packed",
            text: o.arrives
              ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}`
              : "You get a notice when it leaves",
          },
        };
      const ready = o.pickupFrom ? on(o, o.pickupFrom) : today;
      return {
        over,
        day: w.dayNumber(ready),
        aside: {
          title: `Ready ${dayInWords(ready, today)}`,
          text: o.pickupFrom
            ? `${ready !== today && o.roastedOn === today ? "It rests overnight. " : ""}Pick up from ${at(o, o.pickupFrom)}`
            : "You get a notice when it is ready",
        },
      };
    }

    case "ready": {
      const open = w.openNext(o.shop.hours, o.now, zoneOf(o), o.shop.closedDays);
      const isLast = isLastDay(o);
      const over = isLast
        ? "Last day"
        : otherHours(o)?.isDifferent
          ? w.isShut(otherHours(o) ?? { windows: [] })
            ? "Closed today"
            : "Other hours today"
          : o.readyAt
            ? `Ready since ${on(o, o.readyAt) === today ? at(o, o.readyAt) : w.day(on(o, o.readyAt), today)}`
            : "Ready for pickup";
      if (isBetween(o) && o.holdUntil && !isComing)
        return {
          over,
          title: `It waits until ${w.dateName(o.holdUntil)}.`,
          aside: {
            title: open
              ? open.now
                ? `Open until ${w.clock(open.closes)}`
                : `Open ${dayInWords(open.day, today)} from ${w.clock(open.opens)}`
              : "",
            text: o.shop.street ?? o.shop.address,
          },
        };
      if (!open) return { over, title: "It is ready for you." };
      if (isLast && open.day === today)
        return {
          over,
          title: `Held until ${w.clock(open.closes)} today.`,
          aside: { title: "", text: "After that there is no refund" },
        };
      return {
        over,
        title: open.now
          ? `Come by until ${w.clock(open.closes)}.`
          : `Come by ${dayInWords(open.day, today)}, ${w.clock(open.opens)} to ${w.clock(open.closes)}.`,
      };
    }

    case "shipped": {
      const { box } = o;
      const due = w.comesOn(o);
      if (box && w.comesBack(o)) {
        const plan =
          o.planned === "ship"
            ? `${shop} sends it out again the day it is there. You get a notice.`
            : o.planned === "pick_up"
              ? "It waits for you at the shop. You get a notice the day it is there."
              : undefined;
        return {
          over: "USPS could not deliver it",
          title: box.status === "returned" ? "Your box is back." : "Your box is going back.",
          aside: { title: `At ${shop}`, text: box.news ?? "" },
          text: plan,
        };
      }
      const late = w.lateBox(o);
      if (o.isReplaced)
        return {
          over: late ? w.daysLate(late.days) : "It did not come",
          title: `${w.comesInstead(w.lastNewBag(o.newBags)?.bags ?? 1)}.`,
          text: "If this one still turns up, it is yours.",
        };
      if (late) {
        // From this day on they choose. Whoever waits all the same is asked again a few days later.
        const asks = w.plusDays(late.was, o.promises.lateDays);
        const bags = o.items.reduce((n, i) => n + i.quantity, 0);
        const then = `${today < asks ? "The coffee is fine. It rests for a week after roasting anyway. " : ""}${w.lateThen({ ...late, asks, today, bags })}`;
        if (late.now)
          return {
            over: w.daysLate(late.days),
            day: w.dayNumber(late.now),
            aside: {
              title: `Now ${dayInWords(late.now, today)}`,
              text: o.box?.leftLate
                ? `We had said ${w.onDay(late.was, today)}`
                : `USPS moved it from ${w.onDay(late.was, today)}`,
            },
            text: `${o.box?.leftLate ? `${shop} gave it to the mail later than planned. ` : ""}${then}`,
          };
        return { over: w.daysLate(late.days), title: "Your box is late.", text: `${lastSeen(o)}${then}` };
      }
      return {
        over: "On its way",
        day: w.dayNumber(due ?? today),
        aside: {
          title: due ? `Arrives ${dayInWords(due, today)}` : "On its way",
          text:
            box?.news && box.newsAt
              ? `${box.news.replace(/[.]$/, "")}, ${w.dayAndTime(box.newsAt, zoneOf(o), today)}`
              : (box?.news ?? "The label is printed. USPS tells us when it has the box"),
        },
      };
    }

    case "fulfilled": {
      const without = w.overWithout(o);
      if (without || !o.gotItAt)
        return { over: without?.state ?? "", title: `${without?.title ?? ""}.`, text: without?.text };
      const day = on(o, o.gotItAt);
      const when = day === today ? at(o, o.gotItAt) : `${w.day(day, today)}, ${at(o, o.gotItAt)}`;
      const best = w.firstWithBest(o.items)?.best;
      const aside = best
        ? best.from > today
          ? { title: `Best from ${w.day(best.from).split(", ")[1] ?? ""}`, text: settle(o) }
          : { title: `Best until ${w.day(best.until).split(", ")[1] ?? ""}`, text: "" }
        : undefined;
      const bags = w.bagsTheyHave(o);
      if (o.get === "shipping")
        return {
          over: `Delivered ${when}`,
          title: `${bags === 1 ? "One bag" : `${w.sentence(w.numberWord(bags))} bags`} at ${o.gift ? `${friendOf(o.gift)}’s` : "your"} door.`,
          aside: o.gift ? undefined : aside,
        };
      return day === today
        ? {
            over: `Handed over at ${when}`,
            title: o.gift
              ? "It is picked up."
              : `Enjoy it, ${w.firstName(o.pickup?.name ?? "") || "all of it"}.`,
            aside,
          }
        : { over: `Picked up ${when}`, title: "It is on your shelf now.", aside };
    }

    case "expired": {
      const held = o.holdUntil ? `Held until ${w.day(o.holdUntil, today)}` : "Not picked up";
      const days = w.count(o.promises.holdDays, "day");
      if (o.keptUntil && o.keptUntil >= today)
        return {
          over: held,
          title: "It was not picked up.",
          aside: {
            title: `Still yours until ${w.day(o.keptUntil).split(", ")[1] ?? ""}`,
            text: "Come by, or have it shipped once",
          },
          text: `${shop} held it for ${days}, so there is no refund. The bag is still there. You can come for it, or have it shipped once for the postage.`,
        };
      return {
        over: held,
        title: "The bag is gone.",
        text: `${shop} held it for ${days} and kept it for one more week. Coffee does not keep, so it was given away.`,
      };
    }

    default:
      return {
        over: o.status === "cancelled" ? "Cancelled" : "Refunded",
        title: o.status === "cancelled" ? "This order was cancelled." : "Your money went back.",
      };
  }
}

/** The shop has said another hour, before the first one was over (App C.9). */
function newTime(o: Order): Star {
  const ready = o.pickupFrom ?? o.now;
  const day = on(o, ready);
  const isToday = day === o.today;
  const was = o.newTime?.was ?? null;
  const before = !was
    ? ""
    : on(o, was) === day
      ? `Instead of ${at(o, was)}`
      : `Instead of ${w.dayAndTime(was, zoneOf(o), o.today)}`;
  return {
    over: `${w.shortShop(o.shop.name)} needs a little longer`,
    title: isToday ? `Ready at ${at(o, ready)}.` : `Ready ${dayInWords(day, o.today)}, ${at(o, ready)}.`,
    aside: { title: w.sentence(dayInWords(day, o.today)), text: before },
  };
}

/** Today is not like the other days: the power is out, or it is December 24 (App C.10). */
export const otherHours = (o: Order): Order["shop"]["otherDays"][number] | null =>
  o.shop.otherDays.find((d) => d.day === o.today) ?? null;

export const isLastDay = (o: Order): boolean => o.holdUntil !== null && o.holdUntil <= o.today;
/** Neither the first day nor the last one. Then it is not on the lock screen by itself (App C.7). */
export const isBetween = (o: Order): boolean =>
  o.status === "ready" && !isLastDay(o) && o.readyAt !== null && on(o, o.readyAt) < o.today;

const lastSeen = (o: Order): string =>
  o.box?.newsAt
    ? `USPS last saw it on ${w.day(w.dayAt(o.box.newsAt, zoneOf(o)), o.today)}${o.box.news ? `: ${o.box.news.replace(/[.]$/, "")}` : ""}. `
    : "USPS has not told us where it is. ";

/** The shop did not press its button in time. The page says so, so nobody drives there for nothing (App 5.45). */
function notReady(o: Order): Star {
  const shop = w.shortShop(o.shop.name);
  // Its roast day is over, and nobody has said that it is roasted. The promised hour has not come yet.
  const isEarly = o.late === "ask_shop";
  if (o.get === "shipping") {
    // On the day after it should have left, the days that we had named are over, and there is no other one yet.
    return o.arrives
      ? {
          over: isEarly ? "Not packed yet" : "A little late",
          day: w.dayNumber(o.arrives.from),
          aside: { title: "It has not left yet", text: `We asked ${shop}` },
          text: "You get a notice the moment it leaves.",
        }
      : {
          over: "A little late",
          title: "It has not left yet.",
          text: `${shop} should have given it to the mail by now. We asked them, and you get a notice the moment it leaves.`,
        };
  }
  const due = o.pickupFrom;
  return {
    over: due ? `Due ${w.when(on(o, due), o.today)}, ${at(o, due)}` : "A little late",
    day: w.dayNumber(due ? on(o, due) : o.today),
    aside: { title: "Not ready yet", text: `We asked ${shop}` },
    text: "You get a notice the moment it stands on the shelf. Please wait for that before you go.",
  };
}

function waitsForFriend(o: Order, gift: NonNullable<Order["gift"]>): Star {
  const them = friendOf(gift);
  const { asked } = gift;
  return {
    over: `A gift for ${them}`,
    ...(o.roastOn ? { day: w.dayNumber(o.roastOn) } : { title: `We asked ${them} where it goes.` }),
    ...(o.roastOn ? { aside: { title: `We asked ${them}`, text: "Where it goes" } } : {}),
    text: asked
      ? `With an answer by ${w.dayAndTime(asked.answerBy, zoneOf(o), o.today)} it goes in the roast of ${o.roastOn ? w.day(o.roastOn, o.today) : "the next day"}. Otherwise it waits for the next one. Without an answer by ${w.day(on(o, asked.giveUpAt), o.today)} you get your money back.`
      : undefined,
  };
}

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

/** What happened, what comes next. */
export function stepsOf(o: Order): readonly Step[] {
  const { today } = o;
  const day = (d: string) => w.day(d, today);
  const moment = (m: string) => w.dayAndTime(m, zoneOf(o), today);
  const steps: Step[] = [{ name: "Ordered", detail: day(on(o, o.placedAt)), state: "done" }];
  if (o.status === "cancelled" || o.status === "refunded") return steps;
  if (o.gift?.waits)
    return [
      ...steps,
      {
        name: `${friendOf(o.gift)} says where`,
        detail: o.gift.asked ? `By ${moment(o.gift.asked.answerBy)}` : "",
        state: "next",
      },
      { name: "Roasts", detail: o.roastOn ? day(o.roastOn) : "", state: "later" },
      { name: "Arrives", detail: "You get a notice", state: "later" },
    ];

  // Nobody can make it, and no other day is agreed yet.
  if (o.choice?.kind === "cannot_make" && !o.choice.isPart)
    return [...steps, { name: "You choose", detail: `By ${moment(o.choice.answerBy)}`, state: "next" }];

  const roasted = o.roastedOn !== null || !["placed", "scheduled"].includes(o.status);
  if (o.roastOn ?? o.roastedOn) {
    const planned = o.roastedOn ?? o.roastOn ?? today;
    steps.push(
      roasted
        ? { name: "Roasted", detail: day(planned), state: "done" }
        : { name: "Roasts", detail: day(planned), state: "next" },
    );
  }
  if (w.staysInTheShop(o))
    return [
      ...steps,
      { name: "Stopped", detail: w.openStop(o) ? "You choose" : "We look at it", state: "next" },
    ];

  if (o.isReplaced)
    return [
      ...steps,
      ...(o.readyAt ? [{ name: "Ready", detail: moment(o.readyAt), state: "done" as const }] : []),
      ...(o.shippedAt ? [{ name: "Shipped", detail: moment(o.shippedAt), state: "done" as const }] : []),
      o.moneyInstead
        ? { name: "Money back", detail: "", state: "done" }
        : {
            name: `${w.sentence(w.newBags(w.lastNewBag(o.newBags)?.bags ?? 1))} instead`,
            detail: w.lastNewBag(o.newBags)?.number ?? "",
            state: "done",
          },
    ];

  const next = (step: Omit<Step, "state">): Step => ({
    ...step,
    state: steps.every((s) => s.state === "done") ? "next" : "later",
  });

  if (o.get === "shipping") {
    // The way back is no way to them. After it the box is packed once more.
    if (w.comesBack(o) && (o.status === "shipped" || o.choice?.kind === "returned"))
      return [
        ...steps,
        ...(o.shippedAt ? [{ name: "Shipped", detail: moment(o.shippedAt), state: "done" as const }] : []),
        next({
          name: o.box?.status === "returned" ? "Back at the shop" : "Going back",
          detail: o.choice ? "You choose" : w.shortShop(o.shop.name),
        }),
      ];
    if (o.shippedAt) steps.push({ name: "Shipped", detail: moment(o.shippedAt), state: "done" });
    else steps.push(next({ name: "Leaves", detail: "You get a notice" }));
    if (o.gotItAt) steps.push({ name: "Delivered", detail: moment(o.gotItAt), state: "done" });
    else {
      const due = o.box?.expectedOn ? w.comesOn(o) : null;
      const late = w.lateBox(o);
      const planned = o.arrives ? w.days(o.arrives.from, o.arrives.until) : "A few days after that";
      const detail = late && !late.now ? w.daysLate(late.days) : due ? day(due) : planned;
      steps.push(next({ name: "Arrives", detail }));
    }
    return steps;
  }
  if (o.status === "expired") {
    if (o.readyAt) steps.push({ name: "Ready", detail: day(on(o, o.readyAt)), state: "done" });
    if (o.holdUntil) steps.push({ name: "Held until", detail: day(o.holdUntil), state: "done" });
    if (o.keptUntil) {
      const last = { name: "Last day to get it", detail: day(o.keptUntil) };
      steps.push(o.keptUntil < today ? { ...last, state: "done" } : next(last));
    }
    return steps;
  }
  if (o.readyAt)
    steps.push({ name: "Ready", detail: moment(o.readyAt), state: o.status === "ready" ? "next" : "done" });
  else {
    const isLate = o.late !== "on_time";
    // A bag from the shelf has no hour of its own.
    const due = o.pickupFrom
      ? `${isLate ? "Due " : ""}${moment(o.pickupFrom)}`
      : isLate
        ? `We asked ${w.shortShop(o.shop.name)}`
        : "You get a notice";
    steps.push(next({ name: "Ready", detail: due }));
  }
  steps.push(
    o.gotItAt
      ? { name: "Picked up", detail: moment(o.gotItAt), state: "done" }
      : { name: "Picked up", detail: "Say your name", state: "later" },
  );
  return steps;
}

/** One order in the list (App 5.1): its number, two lines, and how far it is. */
export function cardOfOrder(o: OrderBrief): {
  readonly day: string;
  readonly title: string;
  readonly text: string;
  readonly part: number;
} {
  const zone = o.shop.timeZone;
  const { today } = o;
  const pickup = o.pickupFrom ? `Pick up from ${w.deadline(o.pickupFrom, zone, today)}` : "";
  const arrives = o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "";
  const how = o.get === "pickup" ? pickup : arrives;
  const comes = w.comesOn(o);
  if (o.doNotDrink)
    return {
      day: w.dayNumber(comes && comes > today ? comes : today),
      title: w.sentence(w.notToDrink(o.giftFor ? friendOf({ to: o.giftFor }) : null)),
      text: "It is on its way. Open this first",
      part: 0.8,
    };
  if (o.asks)
    return {
      // With the roast that this is about still ahead, that day. A day that is over would only raise a question.
      day: w.dayNumber(o.roastOn && o.roastOn > today ? o.roastOn : today),
      title: "Please choose",
      text: "Something changed",
      part: 0.3,
    };
  if (o.isLate) {
    const due = o.pickupFrom ? w.dayAt(o.pickupFrom, zone) : (o.arrives?.from ?? today);
    return {
      day: w.dayNumber(due),
      title: o.get === "pickup" ? "Not ready yet" : "It has not left yet",
      text: `We asked ${w.shortShop(o.shop.name)}`,
      part: 0.5,
    };
  }
  if (o.giftWaits && o.giftFor)
    return {
      day: w.dayNumber(o.roastOn ?? today),
      title: `Waits for ${friendOf({ to: o.giftFor })}`,
      text: "We asked where it goes",
      part: 0.1,
    };
  switch (o.status) {
    case "ready":
      return {
        day: w.dayNumber(today),
        title: "Ready to pick up",
        text: o.holdUntil ? `Until ${w.day(o.holdUntil, today)}` : "",
        part: 0.9,
      };
    case "roasted": {
      const day =
        o.get === "pickup" && o.pickupFrom ? w.dayAt(o.pickupFrom, zone) : (o.arrives?.from ?? today);
      return {
        day: w.dayNumber(day),
        title: o.get === "pickup" ? `Ready ${dayInWords(day, today)}` : "It is being packed",
        text: how,
        part: 0.65,
      };
    }
    case "shipped": {
      const late = w.lateBox(o);
      if (w.comesBack(o))
        return {
          day: w.dayNumber(today),
          title: "Your box is going back",
          text: `To ${w.shortShop(o.shop.name)}`,
          part: 0.5,
        };
      if (late)
        return {
          day: w.dayNumber(late.now ?? today),
          title: "Your box is late",
          text: late.now ? `Now ${w.onDay(late.now, today)}` : `It was to come by ${w.day(late.was, today)}`,
          part: 0.8,
        };
      return {
        day: w.dayNumber(w.comesOn(o) ?? today),
        title: "On its way",
        text: o.box?.expectedOn ? `Arrives ${w.day(w.comesOn(o) ?? today, today)}` : arrives,
        part: 0.8,
      };
    }
    case "expired":
      return { day: w.dayNumber(today), title: "Not picked up", text: "It is still yours", part: 1 };
    default: {
      if (!o.roastOn) {
        const day = o.pickupFrom ? w.dayAt(o.pickupFrom, zone) : (o.arrives?.from ?? today);
        return {
          day: w.dayNumber(day),
          title: o.get === "pickup" ? "Set aside for you" : "Being packed",
          text: how,
          part: 0.4,
        };
      }
      // From the day it was ordered to the day it is roasted, up to half of the way.
      const all = Math.max(1, w.daysBetween(w.dayAt(o.placedAt, zone), o.roastOn));
      const gone = w.daysBetween(w.dayAt(o.placedAt, zone), today);
      return {
        day: w.dayNumber(o.roastOn),
        title: o.roastOn === today ? "Roasts today" : `Roasts ${dayInWords(o.roastOn, today)}`,
        text: how,
        part: 0.15 + 0.35 * Math.min(1, gone / all),
      };
    }
  }
}

/** The bank shows a refund days later. So long the way to it stands in the list, and not the way to buy it once more. */
export const asksForRefund = (o: OrderBrief): boolean =>
  o.status === "cancelled" &&
  !o.isTest &&
  !o.isNewBag &&
  w.daysBetween(w.dayAt(o.placedAt, o.shop.timeZone), o.today) < 14;

/** "Mar 29, $26.82", "Feb 22, refunded", "Cancelled. Where is my refund?" */
export function earlierSays(o: OrderBrief): string {
  const day = w.day(w.dayAt(o.placedAt, o.shop.timeZone)).split(", ")[1] ?? "";
  if (o.isTest) return `${day}, test order`;
  if (o.doNotDrink) return `${day}, ${w.notToDrink(o.giftFor ? friendOf({ to: o.giftFor }) : null)}`;
  if (o.status === "cancelled")
    return asksForRefund(o) ? "Cancelled. Where is my refund?" : `${day}, cancelled`;
  if (o.status === "refunded") return `${day}, refunded`;
  if (o.status === "expired") return `${day}, not picked up`;
  const bags = w.bagsIn(o.coffees);
  if (o.isReplaced)
    return `${day}, ${o.moneyInstead ? "refunded" : `${w.newBags(bags)} ${bags === 1 ? "comes" : "come"} instead`}`;
  // A roast was stopped after they had it.
  if (o.asks) return `${day}, please choose`;
  if (o.isNewBag) return `${day}, ${w.newBags(bags)}`;
  return o.giftFor ? `${day}, a gift for ${friendOf({ to: o.giftFor })}` : `${day}, ${w.usd(o.totalCents)}`;
}

/** Refunds that the bank sent back, because the card is closed, and how each still gets to them. */
export const refundCameBack = (
  r: Pick<Order["refunds"][number], "amountCents" | "otherWay">,
  timeZone: string,
): string =>
  r.otherWay
    ? `The card is closed, so we paid ${w.usd(r.amountCents)} another way on ${w.monthDay(w.dayAt(r.otherWay.at, timeZone))}: ${r.otherWay.how}${/[.!?]$/.test(r.otherWay.how) ? "" : "."}`
    : `The card is closed, so ${w.usd(r.amountCents)} came back to us. It is still yours: answer our email and tell us how you want it.`;
export const closedCard = (o: Pick<Order, "refunds" | "shop">): string[] =>
  o.refunds.filter((r) => r.status === "failed").map((r) => refundCameBack(r, o.shop.timeZone));

/** Something changed after paying: the top says what, and the page below asks (App 5.22, 5.31, 5.32). */
export function choiceStar(o: Order): Star {
  const c = o.choice;
  if (!c) return starOf(o);
  const shop = w.shortShop(o.shop.name);
  const { today } = o;
  switch (c.kind) {
    case "moved": {
      const day = c.roastOn ?? o.roastOn ?? today;
      const moved = o.items.filter((i) => c.coffees.includes(i.name));
      const later = c.wasOn ? Math.round((Date.parse(day) - Date.parse(c.wasOn)) / 86_400_000) : 0;
      return {
        over: `New date from ${shop}`,
        day: w.dayNumber(day),
        aside: {
          title: `Now ${w.weekdayName(day)}`,
          text:
            later > 0
              ? `${w.sentence(w.numberWord(later))} ${later === 1 ? "day" : "days"} later than planned`
              : "",
        },
        text: [
          c.shopSays,
          w.roastsNow({
            moved: moved.map((i) => w.shortCoffee(i.name)),
            isAll: moved.length === o.items.length,
            on: day,
            today,
            timeZone: zoneOf(o),
            ready: o.get === "pickup" ? c.pickupFrom : null,
            arrives: o.get === "shipping" ? o.arrives : null,
          }),
          c.withoutAnswer === "refund"
            ? "It moved for the second time, so please tell us."
            : "You do not have to do anything.",
        ]
          .filter(Boolean)
          .join(" "),
      };
    }
    case "cannot_make": {
      // The green coffee is late, and the shop says so days before.
      const missed = o.roastOn !== null && o.roastOn > today ? "will miss" : "missed";
      return {
        over: `From ${o.shop.name}`,
        title: c.isPart
          ? `Your ${w.list(c.coffees.map(w.shortCoffee))} ${o.roastOn && !c.isGone ? `${missed} the roast` : c.coffees.length > 1 ? "are not there anymore" : "is not there anymore"}.`
          : o.roastOn && !c.isGone
            ? `It ${missed} ${w.roastOf(o.roastOn, today)}.`
            : "It is not there anymore.",
        text: `${c.shopSays ? `${c.shopSays} ` : ""}Pick what works for you. If you do nothing by ${w.dayAndTime(c.answerBy, zoneOf(o), today)}, ${
          c.isPart
            ? "you get the money for it back, and the rest of your order comes as planned."
            : "we refund you in full."
        }`,
      };
    }
    case "returned": {
      const says = c.note ? `USPS says: ${c.note.replace(/[.]$/, "")}. ` : "";
      return {
        over: "USPS could not deliver it",
        title: o.box?.status === "returned" ? "Your box is back." : "Your box is going back.",
        aside: { title: `At ${shop}`, text: "" },
        text: `${says}Your coffee is fine. ${
          c.fault === "carrier"
            ? "The address was right, so this was USPS and not you."
            : "If the address was right, it was USPS. Then we send it again for free, or you get your money back."
        }`,
      };
    }
    case "late":
      return w.comesBack(o)
        ? {
            over: "Lost on its way back",
            title: `Your box did not get back to ${shop}.`,
            text: `${lastSeen(o)}We count it as lost, and you do not have to wait any longer.`,
          }
        : {
            over: w.daysLate(w.lateBox(o)?.days ?? o.promises.lateDays),
            title: "Your box is late.",
            text: `${lastSeen(o)}${w.lateAsk(w.lateBox(o)?.now ?? null, today)}`,
          };
    case "shop_closed":
      return {
        over: "Closed, or not ready?",
        title: "Sorry, this is not on you.",
        text: `We told ${shop} right away${c.holdUntil ? `, and your bag waits longer, until ${w.day(c.holdUntil, today)}` : ""}.`,
      };
    default:
      return starOf(o);
  }
}

/** "Apple Pay or a card". `wallet`: what this phone has, if somebody has set it up. */
export const waysToPay = (wallet: string | null): string => (wallet ? `${wallet} or a card` : "A card");

/** A name below each other, as it is called out: "Dana", "Kim". A short word stands beside another one where that makes no line longer. */
export function linesOfName(name: string): readonly string[] {
  const parts = name.trim().split(/\s+|(?<=-)/);
  const longest = Math.max(3, ...parts.map((p) => p.length));
  const lines: string[] = [];
  for (const part of parts) {
    const last = lines.at(-1);
    const both = last === undefined ? "" : `${last}${last.endsWith("-") ? "" : " "}${part}`;
    if (last !== undefined && both.length <= longest) lines[lines.length - 1] = both;
    else lines.push(part);
  }
  return lines;
}
