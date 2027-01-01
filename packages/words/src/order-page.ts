import { day, dayAndTime, dayAt, days, monthDay, sentence, shortShop, usd, withDot } from "./base";
import {
  comesBack,
  comesInstead,
  comesOn,
  daysLate,
  friendOf,
  lastNewBag,
  lateBox,
  newBags,
  openStop,
  type overWithout,
  staysInTheShop,
} from "./orders";

// What the page of an order says on the website and in the app alike.

/** A roast that nobody should drink, and this bag of it did not stay in the shop. It goes before everything else that stands on the page. */
export const isUnsafe = (o: {
  readonly stops: readonly { readonly kind: string; readonly fineAgain: boolean; readonly stayed: boolean }[];
}): boolean => o.stops.some((s) => s.kind === "safety" && !s.fineAgain && !s.stayed);

/** "Visa ending 6411", or without a name when the card is not known. */
export const cardOf = (card: string | null): string => card ?? "your card";
export const toCard = (card: string | null): string => `to ${cardOf(card)}`;

interface ClosedCard {
  readonly status?: string;
  readonly amountCents: number;
  /** How one of us paid it instead. */
  readonly otherWay: { readonly at: string; readonly how: string } | null;
}
/** A refund that the bank sent back, because the card is closed, and how it still gets to them. */
export const refundCameBack = (r: ClosedCard, timeZone: string): string =>
  r.otherWay
    ? `The card is closed, so we paid ${usd(r.amountCents)} another way on ${monthDay(dayAt(r.otherWay.at, timeZone))}: ${withDot(r.otherWay.how)}`
    : `The card is closed, so ${usd(r.amountCents)} came back to us. It is still yours: answer our email and tell us how you want it.`;
/** All of them, a sentence or two for each. */
export const closedCard = (o: {
  readonly refunds: readonly ClosedCard[];
  readonly shop: { readonly timeZone: string };
}): string[] => o.refunds.filter((r) => r.status === "failed").map((r) => refundCameBack(r, o.shop.timeZone));

/** A new bag comes in place of a box that is still with the mail. */
export function insteadOfTheBox(
  o: Parameters<typeof lateBox>[0] & { readonly newBags: Parameters<typeof overWithout>[0]["newBags"] },
): { readonly state: string; readonly title: string; readonly text: string } {
  const late = lateBox(o);
  return {
    state: late ? daysLate(late.days) : "It did not come",
    title: comesInstead(lastNewBag(o.newBags)?.bags ?? 1),
    text: comesBack(o) ? "" : "If this one still turns up, it is yours.",
  };
}

// ---- What happened, and what comes next ----

export interface OrderStep {
  readonly name: string;
  readonly detail: string;
  readonly state: "done" | "next" | "later";
}
type OrderWithSteps = Parameters<typeof staysInTheShop>[0] &
  Omit<Parameters<typeof overWithout>[0], "newBags" | "gift"> &
  Parameters<typeof lateBox>[0] & {
    readonly shop: { readonly name: string; readonly timeZone: string };
    readonly placedAt: string;
    readonly roastOn: string | null;
    readonly roastedOn: string | null;
    readonly roastedAt: string | null;
    readonly pickupFrom: string | null;
    readonly readyAt: string | null;
    readonly holdUntil: string | null;
    readonly keptUntil: string | null;
    readonly late: string;
    readonly newBags: readonly {
      readonly number: string;
      readonly state: "comes" | "there" | "off";
      readonly bags: number;
    }[];
    readonly choice: {
      readonly kind: string;
      readonly isPart: boolean;
      readonly answerBy: string;
    } | null;
    readonly gift: {
      readonly to: string;
      readonly waits: boolean;
      readonly asked: { readonly answerBy: string } | null;
    } | null;
  };
/** One step, before it is known which of them is the next one. */
type Plain = readonly [name: string, detail: string, isDone: boolean];

/** `tells`: how somebody hears of it, "We email you" or "You get a notice". */
export function orderSteps(o: OrderWithSteps, tells: string): readonly OrderStep[] {
  const on = (moment: string) => day(dayAt(moment, o.shop.timeZone), o.today);
  const all: Plain[] = [["Ordered", on(o.placedAt), true], ...afterOrdering(o, tells)];
  const next = all.findIndex(([, , isDone]) => !isDone);
  return all.map(([name, detail], i) => ({
    name,
    detail,
    state: next === -1 || i < next ? "done" : i === next ? "next" : "later",
  }));
}

function afterOrdering(o: OrderWithSteps, tells: string): readonly Plain[] {
  if (o.status === "cancelled" || o.status === "refunded") return [];
  if (o.gift?.waits) {
    const by = o.gift.asked ? `By ${moment(o, o.gift.asked.answerBy)}` : "";
    return [
      [`${friendOf(o.gift)} says where`, by, false],
      ["Roasts", o.roastOn ? day(o.roastOn, o.today) : "", false],
      ["Arrives", tells, false],
    ];
  }
  // Nobody can make it, and no other day is agreed yet.
  if (o.choice?.kind === "cannot_make" && !o.choice.isPart)
    return [["You choose", `By ${moment(o, o.choice.answerBy)}`, false]];
  return [...roasting(o), ...afterRoasting(o, tells)];
}
function afterRoasting(o: OrderWithSteps, tells: string): readonly Plain[] {
  if (staysInTheShop(o)) return [["Stopped", openStop(o) ? "You choose" : "We look at it", false]];
  if (o.isReplaced) return replaced(o);
  if (o.get === "shipping") return inABox(o, tells);
  return o.status === "expired" ? notPickedUp(o) : atTheCounter(o, tells);
}

const moment = (o: OrderWithSteps, at: string): string => dayAndTime(at, o.shop.timeZone, o.today);

function roasting(o: OrderWithSteps): readonly Plain[] {
  const on = o.roastedOn ?? o.roastOn;
  if (!on) return [];
  const isDone = o.roastedOn !== null || !["placed", "scheduled"].includes(o.status);
  if (!isDone) return [["Roasts", day(on, o.today), false]];
  return [["Roasted", on === o.today && o.roastedAt ? moment(o, o.roastedAt) : day(on, o.today), true]];
}

/** They never had it, and something else came in its place. */
function replaced(o: OrderWithSteps): readonly Plain[] {
  const last = lastNewBag(o.newBags);
  return [
    ...(o.readyAt ? [["Ready", moment(o, o.readyAt), true] as const] : []),
    ...shipped(o),
    o.moneyInstead
      ? ["Money back", "", true]
      : [`${sentence(newBags(last?.bags ?? 1))} instead`, last?.number ?? "", true],
  ];
}

const shipped = (o: OrderWithSteps): readonly Plain[] =>
  o.shippedAt ? [["Shipped", moment(o, String(o.shippedAt)), true]] : [];

function inABox(o: OrderWithSteps, tells: string): readonly Plain[] {
  // The way back is no way to them. After it the box is packed once more.
  if (comesBack(o) && (o.status === "shipped" || o.choice?.kind === "returned"))
    return [
      ...shipped(o),
      [
        o.box?.status === "returned" ? "Back at the shop" : "Going back",
        o.choice ? "You choose" : shortShop(o.shop.name),
        false,
      ],
    ];
  return [
    ...(o.shippedAt ? shipped(o) : [["Leaves", tells, false] as const]),
    o.gotItAt ? ["Delivered", moment(o, String(o.gotItAt)), true] : ["Arrives", arrives(o), false],
  ];
}
function arrives(o: OrderWithSteps): string {
  const late = lateBox(o);
  if (late && !late.now) return daysLate(late.days);
  const due = o.box?.expectedOn ? comesOn(o) : null;
  if (due) return day(due, o.today);
  return o.arrives ? days(o.arrives.from, o.arrives.until) : "A few days after that";
}

function notPickedUp(o: OrderWithSteps): readonly Plain[] {
  return [
    ...(o.readyAt ? [["Ready", day(dayAt(o.readyAt, o.shop.timeZone), o.today), true] as const] : []),
    ...(o.holdUntil ? [["Held until", day(o.holdUntil, o.today), true] as const] : []),
    ...(o.keptUntil
      ? [["Last day to get it", day(o.keptUntil, o.today), o.keptUntil < o.today] as const]
      : []),
  ];
}

function atTheCounter(o: OrderWithSteps, tells: string): readonly Plain[] {
  const isLate = o.late !== "on_time";
  // A bag from the shelf has no hour of its own.
  const due = o.pickupFrom
    ? `${isLate ? "Due " : ""}${moment(o, o.pickupFrom)}`
    : isLate
      ? `We asked ${shortShop(o.shop.name)}`
      : tells;
  return [
    o.readyAt ? ["Ready", moment(o, o.readyAt), o.status !== "ready"] : ["Ready", due, false],
    o.gotItAt ? ["Picked up", moment(o, String(o.gotItAt)), true] : ["Picked up", "Say your name", false],
  ];
}
