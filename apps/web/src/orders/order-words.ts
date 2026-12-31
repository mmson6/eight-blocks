import type { Order, OrderBrief } from "@eightblocks/contracts";
import type { Step } from "@eightblocks/ui";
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

const zoneOf = (o: Order): string => o.shop.timeZone;
const on = (o: Order, moment: string): string => w.dayAt(moment, zoneOf(o));
const at = (o: Order, moment: string): string => w.time(moment, zoneOf(o));

const bestOf = (o: Order) => w.firstWithBest(o.items)?.best ?? null;
const bestLine = (o: Order): string => {
  const best = bestOf(o);
  if (!best) return "";
  return best.from > o.today
    ? ` It tastes best from ${w.monthDay(best.from)}, so give it a few days.`
    : ` It tastes best until ${w.monthDay(best.until)}.`;
};

export const directionsTo = (shop: {
  readonly name: string;
  readonly street: string | null;
  readonly town: string | null;
}): string => w.directions([shop.name, shop.street, shop.town].filter(Boolean).join(", "));

/** Refunds that the bank sent back, because the card is closed, and how each still gets to them. A sentence or two for each. */
export const closedCard = (o: Pick<Order, "refunds" | "shop">): string[] =>
  o.refunds.filter((r) => r.status === "failed").map((r) => refundCameBack(r, o.shop.timeZone));
export const refundCameBack = (
  r: Pick<Order["refunds"][number], "amountCents" | "otherWay">,
  timeZone: string,
): string =>
  r.otherWay
    ? `The card is closed, so we paid ${w.usd(r.amountCents)} another way on ${w.monthDay(w.dayAt(r.otherWay.at, timeZone))}: ${r.otherWay.how}${/[.!?]$/.test(r.otherWay.how) ? "" : "."}`
    : `The card is closed, so ${w.usd(r.amountCents)} came back to us. It is still yours: answer our email and tell us how you want it.`;

/** The first name of whoever gets it. */
export const friendOf = (gift: { readonly to: string }): string => w.firstName(gift.to) || "your friend";

/** A gift, and nobody has said where it goes (docs/FLOWS.md, situation 38). */
function waitsForFriend(o: Order, gift: NonNullable<Order["gift"]>): Star {
  const them = friendOf(gift);
  const { asked } = gift;
  const roast = o.roastOn ? w.day(o.roastOn, o.today) : "the next roast";
  const until = asked
    ? ` Without an answer by ${w.day(on(o, asked.giveUpAt), o.today)} you get your money back.`
    : "";
  return {
    state: `A gift for ${them}`,
    title: `We asked ${them} where it goes`,
    day: o.roastOn,
    text: asked
      ? `With an answer by ${w.dayAndTime(asked.answerBy, zoneOf(o), o.today)} it goes in the roast of ${roast}. Otherwise it waits for the next one.${until}`
      : "",
  };
}

/** The shop has said another hour, before the first one was over (App C.9). */
function newTime(o: Order): Star {
  const ready = o.pickupFrom ?? o.now;
  const was = o.newTime?.was;
  return {
    state: `${w.shortShop(o.shop.name)} needs a little longer`,
    title: `Ready ${w.dayAndTime(ready, zoneOf(o), o.today)}`,
    day: on(o, ready),
    text: `${was ? `Instead of ${w.dayAndTime(was, zoneOf(o), o.today)}. ` : ""}Please wait for our email before you go. If it is not ready by then, you choose: wait, or all your money back.`,
  };
}

/** A roast that nobody should drink, and this bag of it did not stay in the shop. */
const isUnsafe = (o: Order): boolean => o.stops.some((s) => s.kind === "safety" && !s.fineAgain && !s.stayed);

export function starOf(o: Order): Star {
  const { today } = o;
  const shop = w.shortShop(o.shop.name);
  if (isUnsafe(o) && (o.status === "shipped" || (o.gotItAt && !o.isReplaced)))
    return {
      state: o.gotItAt
        ? `${o.get === "pickup" ? "Picked up" : "Delivered"} ${w.day(on(o, o.gotItAt), today)}`
        : "On its way",
      title: o.gift ? `Please tell ${friendOf(o.gift)} not to drink it` : "Please do not drink this one",
      day: null,
      text: "",
    };
  if (w.staysInTheShop(o)) return { state: "Stopped", day: null, ...w.stays(o) };
  if (o.gift?.waits && o.status === "placed") return waitsForFriend(o, o.gift);
  switch (o.status) {
    case "draft":
      return { state: "Not paid", title: "This order was not paid", day: null, text: "" };

    case "placed":
    case "scheduled": {
      if (o.late !== "on_time") return notReady(o);
      if (o.newTime) return newTime(o);
      if (o.roastOn === null) {
        return {
          state: "From the shelf",
          title: o.get === "pickup" ? `${shop} sets it aside for you` : `${shop} packs it for you`,
          day: today,
          text:
            o.get === "pickup"
              ? `${o.pickupFrom ? `We expect it ${w.when(on(o, o.pickupFrom), today)}, ${at(o, o.pickupFrom)}. ` : ""}We email you when it is ready. Please wait for that before you go.`
              : arrivesText(o),
        };
      }
      return {
        state: "In the next roast",
        title: o.roastOn === today ? "Roasts today" : `Roasts ${w.longDay(o.roastOn)}`,
        day: o.roastOn,
        text:
          o.get === "pickup"
            ? `${o.pickupFrom ? `Pick up from ${w.dayAndTime(o.pickupFrom, zoneOf(o), today)}. ` : ""}We email you when it is ready.`
            : arrivesText(o),
      };
    }

    case "roasted": {
      if (o.late !== "on_time") return notReady(o);
      if (o.newTime) return newTime(o);
      const state = roastedWhen(o);
      if (o.get === "shipping") {
        return {
          state,
          title: o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "It is being packed",
          day: o.arrives?.from ?? today,
          text: "It is being packed. We email you when the mail has it.",
        };
      }
      const ready = o.pickupFrom ? on(o, o.pickupFrom) : today;
      const hint = w.when(ready, today);
      const date = w.longDay(ready).split(", ")[1] ?? "";
      return {
        state,
        title:
          hint === "today" || hint === "tomorrow" ? `Ready ${hint}, ${date}` : `Ready ${w.longDay(ready)}`,
        day: ready,
        text: `${o.pickupFrom ? `From ${at(o, o.pickupFrom)} at ${o.shop.name}. ` : ""}We email you when it stands on the shelf.`,
      };
    }

    case "ready": {
      const name = o.pickup?.name ?? "";
      const where = `At the counter, say your name: ${name}. ${o.isTest ? "" : "It is paid. "}${o.shop.name}, ${o.shop.address}.`;
      const open = w.openNext(o.shop.hours, o.now, zoneOf(o), o.shop.closedDays);
      // "Closes earlier today: the power is out" (App C.10).
      const special = o.shop.otherDays.find((d) => d.day === today);
      const says = special?.note ? `${shop} says: “${special.note}” ` : "";
      const state = !special?.isDifferent
        ? "Ready for pickup"
        : w.isShut(special)
          ? "Ready, and closed today"
          : "Ready, and other hours today";
      if (!open) return { state, title: "Ready for you", day: today, text: `${says}${where}` };
      const title = open.now
        ? `Come by until ${w.clock(open.closes)} today`
        : `Come by ${w.when(open.day, today)}, ${w.clock(open.opens)} to ${w.clock(open.closes)}`;
      return { state, title, day: open.day, text: `${says}${where}` };
    }

    case "shipped": {
      const news = o.box?.news ? sentenceOf(o, o.box.news, o.box.newsAt) : "";
      const due = w.comesOn(o);
      const late = w.lateBox(o);
      if (o.isReplaced)
        return {
          state: late ? w.daysLate(late.days) : "It did not come",
          title: w.comesInstead(w.lastNewBag(o.newBags)?.bags ?? 1),
          day: null,
          text: "If this one still turns up, it is yours.",
        };
      if (late) {
        const asks = w.plusDays(late.was, o.promises.lateDays);
        const bags = o.items.reduce((n, i) => n + i.quantity, 0);
        const then = w.lateThen({ ...late, asks, today, bags });
        return {
          state: w.daysLate(late.days),
          title: late.now ? `Now it arrives ${w.longDay(late.now)}` : "Your box is late",
          day: late.now,
          text: late.now
            ? `${w.whyLate({ leftLate: o.box?.leftLate ?? false, was: late.was, today, shop })}. The coffee is fine, it rests for a week after roasting anyway. ${then}`
            : `${news}${news ? " " : ""}${then}`,
        };
      }
      if (w.comesBack(o)) {
        return {
          state: "Coming back",
          title: "Your box is going back",
          day: null,
          text: `${o.box?.news ? `USPS says: ${dot(o.box.news)} ` : ""}${
            o.planned === "ship"
              ? `${shop} sends it out again the day it is there. We email you.`
              : o.planned === "pick_up"
                ? "It waits for you at the shop. We email you the day it is there."
                : ""
          }`.trim(),
        };
      }
      return {
        state: "On its way",
        title: due ? `Arrives ${w.longDay(due)}` : "Your box is on its way",
        day: due ?? today,
        text: news || "The label is printed. The mail tells us when it has the box.",
      };
    }

    case "fulfilled": {
      const without = w.overWithout(o);
      if (without || !o.gotItAt) return { state: "", title: "", text: "", ...without, day: null };
      const day = on(o, o.gotItAt);
      const when = day === today ? "today" : w.day(day, today);
      if (o.get === "shipping") {
        return {
          state: "Delivered",
          title: `Delivered ${when}, ${at(o, o.gotItAt)}`,
          day,
          text: `${o.box?.news ? `${dot(o.box.news)}` : ""}${o.gift ? "" : bestLine(o)}`.trim(),
        };
      }
      return {
        state: "Picked up",
        title:
          day === today
            ? `You picked it up at ${at(o, o.gotItAt)}`
            : `You picked it up on ${w.day(day, today)}`,
        day,
        text: `${bestLine(o)}${w.daysBetween(day, today) < 7 ? " In a week we ask you one question." : ""}`.trim(),
      };
    }

    case "expired": {
      const held = o.holdUntil ? w.day(o.holdUntil, today) : "the last day";
      const kept = o.keptUntil;
      if (kept && kept >= today) {
        return {
          state: `Not picked up by ${held}`,
          title: `It is still yours until ${w.monthDay(kept)}`,
          day: kept,
          text: `${shop} held it for ${w.count(o.promises.holdDays, "day")}, so there is no refund. The bag is still there: come by, or have it shipped once.`,
        };
      }
      return {
        state: `Not picked up by ${held}`,
        title: "The bag is gone",
        day: null,
        text: `${shop} held it for ${w.count(o.promises.holdDays, "day")} and kept it for one more week. Coffee does not keep, so it was given away.`,
      };
    }

    case "cancelled":
    case "refunded": {
      const back = o.refunds.filter((r) => r.status !== "failed").reduce((n, r) => n + r.amountCents, 0);
      return {
        state: o.status === "cancelled" ? "Cancelled" : "Refunded",
        title:
          back > 0
            ? `${w.usd(back)} is on its way back`
            : o.status === "cancelled"
              ? "This order was cancelled"
              : "Your money went back",
        day: null,
        text: "",
      };
    }
  }
}

/** The shop did not press its button in time. The page says so, so nobody drives there for nothing (Web 3.43). */
function notReady(o: Order): Star {
  const shop = w.shortShop(o.shop.name);
  const due = o.pickupFrom;
  // Its roast day is over, and nobody has said that it is roasted. The promised hour has not come yet.
  const isEarly = o.late === "ask_shop";
  if (o.get === "shipping") {
    return {
      state: isEarly ? "Not packed yet" : "A little late",
      title: "It has not left yet",
      // On the day after it should have left, the days that we had named are over, and there is no other one yet.
      day: o.arrives?.from ?? null,
      text: isEarly
        ? `We asked ${shop}, and we email you the moment it leaves.`
        : `${shop} should have given it to the mail by now. We asked them, and we email you the moment it leaves.`,
    };
  }
  const when = due ? `${w.when(on(o, due), o.today)}, ${at(o, due)}` : null;
  const planned = when ? `${shop} planned it for ${when}. ` : `${shop} is late with it. `;
  return {
    state: isEarly && when ? `Due ${when}` : "A little late",
    title: "It is not ready yet",
    day: due ? on(o, due) : o.today,
    text: `${isEarly ? `We asked ${shop}` : `${planned}We asked them`}, and we email you the moment it stands on the shelf. Please wait for that before you go.`,
  };
}

function roastedWhen(o: Order): string {
  const day = o.roastedOn ?? o.roastOn;
  if (!day) return "Roasted";
  if (day !== o.today) return `Roasted ${w.nearDay(day, o.today)}`;
  const early = o.roastedAt !== null && Number(new Date(o.roastedAt)) > 0 && isMorning(o, o.roastedAt);
  return early ? "Roasted this morning" : "Roasted today";
}
const isMorning = (o: Order, moment: string): boolean => w.time(moment, zoneOf(o)).endsWith("am");

const arrivesText = (o: Order): string =>
  o.arrives
    ? `Arrives ${w.daysInFull(o.arrives.from, o.arrives.until)}. We email you when it leaves.`
    : "We email you when it leaves.";

const dot = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);
const sentenceOf = (o: Order, news: string, when: string | null): string =>
  when ? `${news.replace(/[.]$/, "")} on ${w.dayAndTime(when, zoneOf(o), o.today)}.` : dot(news);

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
      { name: "Arrives", detail: "We email you", state: "later" },
    ];

  const roasted = o.roastedOn !== null || !["placed", "scheduled"].includes(o.status);
  if (o.roastOn ?? o.roastedOn) {
    const planned = o.roastedOn ?? o.roastOn ?? today;
    steps.push(
      roasted
        ? {
            name: "Roasted",
            detail: planned === today && o.roastedAt ? moment(o.roastedAt) : day(planned),
            state: "done",
          }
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
    else steps.push(next({ name: "Leaves", detail: "We email you" }));
    if (o.gotItAt) steps.push({ name: "Delivered", detail: moment(o.gotItAt), state: "done" });
    else {
      const due = o.box?.expectedOn ? w.comesOn(o) : null;
      const late = w.lateBox(o);
      const planned = o.arrives ? w.days(o.arrives.from, o.arrives.until) : "A few days after that";
      steps.push(
        next({
          name: "Arrives",
          detail: late && !late.now ? w.daysLate(late.days) : due ? day(due) : planned,
        }),
      );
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
  if (o.readyAt) {
    steps.push({
      name: "Ready",
      detail: moment(o.readyAt),
      state: o.status === "ready" ? "next" : "done",
    });
  } else {
    const isLate = o.late !== "on_time";
    // A bag from the shelf has no hour of its own.
    const due = o.pickupFrom
      ? `${isLate ? "Due " : ""}${moment(o.pickupFrom)}`
      : isLate
        ? `We asked ${w.shortShop(o.shop.name)}`
        : "We email you";
    steps.push(next({ name: "Ready", detail: due }));
  }
  steps.push(
    o.gotItAt
      ? { name: "Picked up", detail: moment(o.gotItAt), state: "done" }
      : { name: "Picked up", detail: "Give your name", state: "later" },
  );
  return steps;
}

export interface Pill {
  readonly text: string;
  readonly tone?: "good" | "bad" | "look" | "on";
}
/** One order in the list (Web 3.7). */
export function pillOf(o: OrderBrief): Pill {
  if (o.doNotDrink)
    return { text: w.sentence(w.notToDrink(o.giftFor ? friendOf({ to: o.giftFor }) : null)), tone: "bad" };
  if (o.asks) return { text: "Please choose", tone: "look" };
  if (o.isReplaced) return { text: o.moneyInstead ? "Refunded" : w.comesInstead(w.bagsIn(o.coffees)) };
  if (o.isLate) return { text: o.get === "pickup" ? "Not ready yet" : "It has not left yet", tone: "look" };
  if (o.giftWaits && o.giftFor && o.status === "placed")
    return { text: `Waits for ${friendOf({ to: o.giftFor })}`, tone: "look" };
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

/** "Visa ending 6411", or without a name when the card is not known. */
export const cardOf = (card: string | null): string => card ?? "your card";
export const toCard = (card: string | null): string => (card ? `to ${card}` : "to your card");
