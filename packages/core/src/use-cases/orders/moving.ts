import { closeInTaste } from "../../catalog/taste";
import { arrival, leftLate } from "../../orders/arrival";
import { CHOICES, type ChoiceOption } from "../../orders/choices";
import { holdLonger, nextOpenDay } from "../../orders/hold";
import { readyWhenOpen } from "../../orders/ready-when-open";
import type { Address } from "../../ports/shipping-labels";
import { boxOf } from "../../pricing/parcel";
import { atLocal, localTime } from "../../shared/local-time";
import { cents } from "../../shared/money";
import { addDays, daysBetween, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { boxPrice, forLists, type MenuCoffee, type MenuShop, openDaysOf } from "../menu";
import { shelfPromise } from "../price-bag";
import type { By, OrderChange, OrderItem, OrderRecord, Tx } from "../tx";
import type { OpenChoice } from "./choose";
import { mayLeaveTheShop, settleStops } from "./held";
import { may } from "./may";
import { giveMoneyBack, givePostageBack } from "./money-back";
import { dayOfTrip, isAwaited } from "./one-trip";
import { closeOther } from "./questions";

// How an order takes another way: another roast, a box instead of the counter, a longer wait on the shelf. Used by the
// customer, the shop, the clock and by us alike.

export type PostageBecause = "ship_instead" | "send_again";

/** The bag leaves with the mail instead of waiting on the shelf. It can happen once. */
export async function becomeParcel(
  tx: Tx,
  order: OrderRecord,
  because: PostageBecause,
  shipTo: Address,
  by: By,
  now: Date,
  /** Free for the customer: who pays the label. null: the customer has paid the postage. */
  labelOn: "roastery" | "platform" | null = null,
): Promise<void> {
  const to = may(order, because, "us", now);
  await mayLeaveTheShop(tx, order);
  const leavesOn = leavesNext(order, localTime(now, order.shop.timeZone).day);
  await tx.orders.step(order, {
    to,
    event: because === "send_again" ? "reshipped" : "changed",
    at: now,
    by,
    note: because,
    change: {
      fulfillment: "shipping",
      shipTo,
      arrives: await arrivesAt(tx, order, leavesOn),
      leavesOn,
      readyAt: null,
      holdUntil: null,
      labelOn,
    },
  });
  if (because === "send_again") await tx.boxes.close(order.id);
  await closeOther(tx, order.id, "ship", now);
  await tx.outbox.add({
    kind: "email",
    email: "order_changed",
    about: {
      orderId: order.id,
      what: because === "send_again" ? "ship,again" : "ship",
      at: now.toISOString(),
    },
  });
  await tx.outbox.add({
    kind: "email",
    email: "shop_new_order",
    about: { orderId: order.id, because },
  });
}

/** What the customer chose while the box was still on its way back. It happens the day it is there. */
export interface ReturnPlan {
  readonly option: "pick_up" | "ship";
  readonly shipTo: Address | null;
  /** They paid the postage. Otherwise the mail was at fault, and the label is on us. */
  readonly paid: boolean;
}
export const planInOffers = (plan: ReturnPlan): Record<string, string> => ({
  planned: plan.option,
  ...(plan.shipTo ? { shipTo: JSON.stringify(plan.shipTo) } : {}),
  ...(plan.paid ? { paid: "yes" } : {}),
});
export function planFromOffers(offers: Readonly<Record<string, string>>): ReturnPlan | null {
  if (offers.planned !== "pick_up" && offers.planned !== "ship") return null;
  return {
    option: offers.planned,
    shipTo: offers.shipTo ? (JSON.parse(offers.shipTo) as Address) : null,
    paid: offers.paid === "yes",
  };
}
/** The box is on its way back to the shop, and nobody can touch it yet. */
export const isComingBack = (order: Pick<OrderRecord, "status" | "cameBack">): boolean =>
  order.status === "shipped" && !order.cameBack;

/** What stays true of such a plan when the box gets lost on its way back, or comes back too late: where they want their coffee. */
export function wishIn(offers: Readonly<Record<string, string>>): Record<string, string> {
  const plan = planFromOffers(offers);
  return plan ? planInOffers({ ...plan, paid: false }) : {};
}

/**
 * A new bag comes instead of a box that the mail was to bring back. It goes where they wanted that one to go, or the mail would not find their door a
 * second time. null: the address was wrong, and they have not named another one yet.
 */
export async function wayOfNewBag(tx: Tx, order: OrderRecord): Promise<OrderRecord | null> {
  const open = await tx.choices.openOf(order.id);
  if (open?.kind === "returned") return open.offers.fault === "carrier" ? order : null;
  if (!isComingBack(order) || (await tx.boxes.last(order.id))?.status !== "returning") return order;
  const plan = planFromOffers((await tx.choices.last(order.id))?.offers ?? {});
  if (!plan) return order;
  return plan.shipTo ? { ...order, shipTo: plan.shipTo } : { ...order, fulfillment: "pickup", shipTo: null };
}

/** They had paid for a second way of their box, and it does not go out again. True: this money goes back now. */
export async function secondPostageBack(
  tx: Tx,
  order: OrderRecord,
  reason: "not_arrived" | "batch_stopped",
  now: Date,
): Promise<boolean> {
  const last = await tx.choices.last(order.id);
  if (last?.kind !== "returned" || !planFromOffers(last.offers)?.paid) return false;
  const second = (await tx.postage.paidFor(order.id)).at(-1);
  if (!second || second.left <= 0) return false;
  await givePostageBack(tx, order, { reason, by: "rule", now, only: second.id });
  return true;
}

/** Written down now, done the day the box is back (`boxNews`). */
export async function planReturn(
  tx: Tx,
  order: OrderRecord,
  choice: Pick<OpenChoice, "id" | "options" | "offers">,
  plan: ReturnPlan,
  by: By,
  now: Date,
): Promise<void> {
  await tx.choices.change(choice.id, {
    options: choice.options,
    offers: { ...choice.offers, ...planInOffers(plan) },
  });
  await tx.choices.answer(choice.id, plan.option, now);
  await tx.orders.note(
    order.id,
    "changed",
    now,
    by,
    plan.option === "ship" ? "send_again" : "pickup_instead",
  );
}

/** The box that came back waits at the shop like any pickup. */
export async function waitAtTheShop(tx: Tx, order: OrderRecord, by: By, now: Date): Promise<void> {
  const to = may(order, "pickup_instead", by.kind === "system" ? "clock" : "customer", now);
  await tx.orders.step(order, {
    to,
    event: "changed",
    at: now,
    by,
    note: "pickup_instead",
    // The hour of its roast is long over. If it counted, the shop would be late in the minute in which the mail brings the box back, and pay for it.
    change: { fulfillment: "pickup", shipTo: null, arrives: null, readyBy: shelfPromise(order.shop, now) },
  });
  await tx.boxes.close(order.id);
}

/** When it is in the shop already, the next working day. Otherwise when its roast leaves. */
export function leavesNext(order: OrderRecord, today: PlainDate): PlainDate {
  const waits = order.status === "placed" || order.status === "scheduled";
  if (waits && order.boxesLeaveAt) return localTime(order.boxesLeaveAt, order.shop.timeZone).day;
  const tomorrow = addDays(today, 1);
  const { weekdays, daysOff } = openDaysOf(order.shop);
  for (let i = 0, on = tomorrow; i < 14; i++, on = addDays(on, 1)) {
    const weekday = new Date(`${on}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && !daysOff.includes(on) && (weekdays.length === 0 || weekdays.includes(weekday)))
      return on;
  }
  return tomorrow;
}

export async function arrivesAt(tx: Tx, order: OrderRecord, leavesOn: PlainDate) {
  const box = boxPrice(order.shop, boxOf(order.items).grams);
  const days = { min: box?.daysMin ?? 2, max: box?.daysMax ?? 4 };
  return arrival(leavesOn, days, await tx.shopping.mailHolidays(leavesOn));
}

/**
 * The shop gave the box away later than planned, and since then the mail is in time with it. Whoever does not want to wait gets another bag or the
 * money from the shop then **(proposed)**. As soon as the mail is late with it, too, it is on us, like every other late box.
 */
export async function isShopsDelay(tx: Tx, order: OrderRecord, now: Date): Promise<boolean> {
  const zone = order.shop.timeZone;
  const left = (await tx.boxes.last(order.id))?.scannedAt ?? null;
  if (!left || !leftLate(order.leavesOn, left, zone)) return false;
  const { until } = await arrivesAt(tx, order, localTime(left, zone).day);
  return localTime(now, zone).day <= until;
}

/** The bag waits longer: the door was closed, or somebody had to answer first. The customer hears the new last day. */
export async function longerHold(tx: Tx, order: OrderRecord, by: By, now: Date): Promise<void> {
  const to = may(order, "extend_hold", "us", now);
  const today = localTime(now, order.shop.timeZone).day;
  const until = order.holdUntil && order.holdUntil > today ? order.holdUntil : today;
  await tx.orders.step(order, {
    to,
    event: "hold_extended",
    at: now,
    by,
    change: { holdUntil: holdLonger(until, order.shop.market.closedExtraDays, openDaysOf(order.shop)) },
  });
  await tx.outbox.add({
    kind: "email",
    email: "ready",
    about: { orderId: order.id, again: "longer", at: now.toISOString() },
  });
}

export interface RoastRecord {
  readonly id: string;
  readonly roasteryId: string;
  readonly roastOn: PlainDate;
  readonly orderBy: Date;
  readonly pickupFrom: Date;
  readonly boxesLeaveAt: Date;
  readonly status: "open" | "closed" | "roasted" | "cancelled";
  readonly roastedAt: Date | null;
}

/** The day of an order with these bags. null: it is what it was, or no roast makes any of them anymore. */
async function newDayOf(
  tx: Tx,
  order: OrderRecord,
  items: readonly OrderItem[],
): Promise<{ readonly last: RoastRecord; readonly change: OrderChange } | null> {
  const roasts = new Map<string, RoastRecord>();
  const bags = [];
  for (const i of items) {
    if (i.roastId === null) continue;
    const roast = roasts.get(i.roastId) ?? (await tx.roasts.get(i.roastId));
    roasts.set(roast.id, roast);
    bags.push({ roast, isAwaited: isAwaited(i) });
  }
  const day = dayOfTrip(bags);
  if (!day || (day.last.id === order.roastId && day.last.roastOn === order.roastOn)) return null;
  const { last, changeUntil } = day;
  const leavesOn = localTime(last.boxesLeaveAt, order.shop.timeZone).day;
  return {
    last,
    change: {
      roastId: last.id,
      roastOn: last.roastOn,
      changeUntil,
      ...(order.fulfillment === "shipping"
        ? { arrives: await arrivesAt(tx, order, leavesOn), leavesOn }
        : {}),
    },
  };
}

/**
 * Other roasts make these bags. The order goes back to "placed" and can be changed again until its order-by time. With "one trip" (Web 2.8) another
 * bag of it can come out of a later roast: then its day stays, and there is nothing to tell. Returns the roast that decides the new day.
 */
export async function moveBags(
  tx: Tx,
  order: OrderRecord,
  /** By the lines of the order. */
  roasts: ReadonlyMap<string, string>,
  by: By,
  now: Date,
  note?: string,
): Promise<RoastRecord | null> {
  const to = may(order, "move_roast", "us", now);
  for (const [id, roastId] of roasts) await tx.orders.changeItem(id, { roastId });
  await settleStops(tx, order.id, now, true);
  const day = await newDayOf(
    tx,
    order,
    order.items.map((i) => ({ ...i, roastId: roasts.get(i.id) ?? i.roastId })),
  );
  if (!day) return null;
  await tx.orders.step(order, {
    to,
    event: "moved",
    at: now,
    by,
    ...(note ? { note } : {}),
    change: day.change,
  });
  return day.last;
}

/**
 * The money for these bags went back, and the rest still comes. Its day is that of what is left. If all of that is roasted, the order goes on the list
 * of what can stand on the shelf, because no roast makes anything for it anymore.
 */
export async function goOnWithout(
  tx: Tx,
  order: OrderRecord,
  itemIds: readonly string[],
  by: By,
  now: Date,
): Promise<void> {
  for (const id of itemIds) await tx.orders.changeItem(id, { roastId: null });
  // A bag that was bought from the shelf waits for no roast (`changeUntil`), and what is roasted stays roasted.
  if (!["placed", "scheduled"].includes(order.status) || order.changeUntil === null) return;
  const rest = order.items.filter((i) => !itemIds.includes(i.id));
  if (rest.length === 0) return;
  if (!rest.some(isAwaited)) {
    const to = may(order, "roast", "roastery", now);
    await tx.orders.step(order, {
      to,
      event: "roasted",
      at: now,
      by,
      note: "the_rest",
      change: await whenAllIsThere(tx, order, rest, now),
    });
    return;
  }
  const day = await newDayOf(tx, order, rest);
  if (day)
    await tx.orders.step(order, {
      to: order.status,
      event: "moved",
      at: now,
      by,
      note: "the_rest",
      change: day.change,
    });
}

/**
 * No roast has to make anything for it anymore, so the day of the one that is not needed does not count. It is ready in the first open hour, as a bag
 * from the shelf, or with the roast that has just made it.
 */
async function whenAllIsThere(
  tx: Tx,
  order: OrderRecord,
  bags: readonly OrderItem[],
  now: Date,
): Promise<OrderChange> {
  const made: RoastRecord[] = [];
  for (const id of new Set(bags.flatMap((i) => i.roastId ?? []))) made.push(await tx.roasts.get(id));
  const last = (days: readonly Date[]) => new Date(Math.max(...days.map((d) => d.getTime())));
  if (order.fulfillment === "pickup")
    return { readyBy: last([shelfPromise(order.shop, now), ...made.map((r) => r.pickupFrom)]) };
  const zone = order.shop.timeZone;
  const leavesOn = [
    leavesNext({ ...order, status: "roasted" }, localTime(now, zone).day),
    ...made.map((r) => localTime(r.boxesLeaveAt, zone).day),
  ]
    .sort()
    .at(-1) as PlainDate;
  return { arrives: await arrivesAt(tx, order, leavesOn), leavesOn };
}

/** A similar coffee instead. If it costs more we pay the difference, if it costs less the customer gets it back. */
export async function swapItems(
  tx: Tx,
  order: OrderRecord,
  itemIds: readonly string[],
  variantId: string,
  now: Date,
): Promise<void> {
  const [coffee] = await tx.shopping.menu([variantId]);
  const size = coffee?.sizes.find((s) => s.variantId === variantId);
  if (!coffee || !size) throw new Refused("sold_out");
  for (const item of order.items.filter((i) => itemIds.includes(i.id))) {
    const difference = (size.price - item.price) * item.quantity;
    await tx.orders.changeItem(item.id, {
      variantId,
      name: coffee.name,
      size: size.label,
      grams: size.grams,
      ...(size.grinds.includes(item.grind) ? {} : { grind: size.grinds[0] ?? "whole_bean" }),
      // Whoever takes the money for it later gets what it has cost them.
      ...(difference === 0 ? {} : { price: size.price }),
    });
    if (difference > 0) await tx.orders.payDifference(order, cents(difference), now);
    if (difference < 0) {
      await giveMoneyBack(tx, {
        order,
        coffee: cents(-difference),
        postageToo: false,
        reason: "cannot_make",
        undoesSale: true,
        by: "rule",
        now,
      });
    }
  }
}

/** What to offer when a coffee cannot be made: its next roast, and the closest coffee that can be had as soon. */
export async function offersFor(
  tx: Tx,
  order: OrderRecord,
  itemIds: readonly string[],
  now: Date,
  notRoast: string | null,
): Promise<{ readonly options: readonly ChoiceOption[]; readonly offers: Record<string, string> }> {
  const item = order.items.find((i) => itemIds.includes(i.id));
  if (!item) throw new NotFound("order line");
  const menu = await tx.shopping.menuOf(order.shop.id);
  const mine = menu.find((c) => c.id === item.productId);
  const open = (c: MenuCoffee | undefined) =>
    c?.roasts.find(
      (r) => r.id !== notRoast && r.orderBy > now && (r.room === null || r.room >= item.quantity),
    );
  const next = mine?.saleState === "on_sale" && mine.status === "published" ? open(mine) : undefined;
  const wanted = mine ? forLists(mine, null) : null;
  const others = menu.filter(
    (c) => c.id !== item.productId && c.status === "published" && open(c) !== undefined,
  );
  const similar = wanted
    ? closeInTaste(
        wanted,
        others.map((c) => forLists(c, null)),
      )[0]
    : undefined;
  const size =
    similar?.sizes.find((s) => s.available && s.label === item.size) ??
    similar?.sizes.find((s) => s.available);
  const roast = next ?? (similar ? open(similar) : undefined);
  const offers: Record<string, string> = { items: itemIds.join(",") };
  if (roast) {
    offers.roastId = roast.id;
    offers.roastOn = roast.roastOn;
    offers.pickupFrom = roast.pickupFrom.toISOString();
  }
  if (similar && size && roast && open(similar)?.id === roast.id) {
    offers.swapVariantId = size.variantId;
    offers.swapName = similar.name;
    offers.swapDifference = String((size.price - item.price) * item.quantity);
  }
  return {
    options: CHOICES.cannot_make.options.filter(
      (x) => x === "refund" || (x === "next_roast" ? next !== undefined : offers.swapVariantId !== undefined),
    ),
    offers,
  };
}

/** The evening of a day at a shop: until then a customer can answer. */
export const eveningOf = (day: PlainDate, timeZone: string): Date => atLocal(day, 18 * 60, timeZone);

/** When pickup starts and boxes leave after a roast went to another day: as many days later, on an open day, at an hour at which the door is open. */
export function timesOn(
  roast: {
    readonly roastOn: PlainDate;
    readonly orderBy: Date;
    readonly pickupFrom: Date;
    readonly boxesLeaveAt: Date;
  },
  to: PlainDate,
  shop: MenuShop,
): { readonly orderBy: Date; readonly pickupFrom: Date; readonly boxesLeaveAt: Date } {
  const days = daysBetween(roast.roastOn, to);
  const shift = (at: Date, open: boolean): Date => {
    const local = localTime(at, shop.timeZone);
    const day = addDays(local.day, days);
    const hours = openDaysOf(shop);
    return atLocal(
      open && hours.weekdays.length > 0 ? nextOpenDay(day, hours) : day,
      local.minutes,
      shop.timeZone,
    );
  };
  return {
    orderBy: shift(roast.orderBy, false),
    pickupFrom: readyWhenOpen(shop, shift(roast.pickupFrom, true)),
    boxesLeaveAt: shift(roast.boxesLeaveAt, false),
  };
}
