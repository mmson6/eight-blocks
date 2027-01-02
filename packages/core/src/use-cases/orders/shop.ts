import { CHOICES, whenSilent } from "../../orders/choices";
import { firstNewsAt } from "../../orders/first-news";
import { holdUntil } from "../../orders/hold";
import { canBeRoasted, roastNow } from "../../orders/roast-now";
import { type OrderStatus, takenBackBy, UNDO_READY_MINUTES } from "../../orders/transitions";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { OLDEST_TAP_HOURS, UNDO_MINUTES } from "../../shared/limits";
import { localTime } from "../../shared/local-time";
import { addDays, daysBetween, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import type { Who } from "../../shared/who";
import { openDaysOf } from "../menu";
import { shelfPromise } from "../price-bag";
import { joinStops } from "../problems/join-stops";
import { leaveOut } from "../regular/leave-out";
import type { By, OrderItem, OrderRecord, Tx } from "../tx";
import { joinStopsOfBusinesses } from "../wholesale/stopped";
import { nobodyWaitsFor, personOf } from "./arrivals";
import { askWhatInstead } from "./asking";
import { changed } from "./changed";
import { withoutTheMissing, withoutTheStopped } from "./choose";
import { giftWaits } from "./gifts";
import { mayLeaveTheShop } from "./held";
import { coffeesIn } from "./in-a-set";
import { may } from "./may";
import { arrivesAt, eveningOf, moveBags, timesOn } from "./moving";
import { isAwaited, madeIn } from "./one-trip";
import { missingIn } from "./questions";

// What a shop does with its orders, in the order of a day: roast, set aside, hand over. Each tap can come twice, late,
// or after the customer was faster.

export interface ShopDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
/** Somebody of the team. The API has checked that they may, and the database asks again. */
export interface Member {
  readonly userId: string;
  readonly shopId: string;
  /** The device on which somebody tapped. It gets no notice about it. */
  readonly session?: string;
}
const whoIs = (m: Member): Who => ({ kind: "user", userId: m.userId });
const byMember = (m: Member): By => ({ kind: "roastery_member", userId: m.userId });

/** When it was done. A tap that has waited says how long ago that was, because the clock of a tablet can be wrong. */
export interface TapTime {
  /** In seconds. */
  readonly ago?: number;
  /** An undo that came together with its step. So nobody has heard of the step yet, however long both have waited. */
  readonly withItsStep?: boolean;
}
export function tappedAt(now: Date, { ago = 0 }: TapTime): Date {
  if (ago > OLDEST_TAP_HOURS * 3600) throw new Refused("too_late", { why: "too_old" });
  return new Date(now.getTime() - Math.max(0, ago) * 1000);
}
/** "Undo" counts from when it was pressed. One that comes an hour after its step finds the money and the points gone. */
function undoneAt(now: Date, when: TapTime): Date {
  if (!when.withItsStep && (when.ago ?? 0) > 3600) throw new Refused("too_late");
  return tappedAt(now, when);
}

const later = (a: Date, b: Date): Date => (a > b ? a : b);
const minutesLater = (at: Date, minutes: number): Date => new Date(at.getTime() + minutes * 60_000);
/**
 * When the others hear of a tap that can be taken back. One that has waited for a signal comes together with its undo, and that one is played
 * right behind it. So even then there is half a minute.
 */
const heardAt = (now: Date, at: Date, minutes: number): Date =>
  later(minutesLater(now, 0.5), minutesLater(at, minutes));

/** Why the shop needs longer, or cannot make it. The customer reads a sentence for each (docs/FLOWS.md). */
export type ShopReason = "repair" | "illness" | "green_late" | "bad_batch" | "other";
export const REASONS: Readonly<Record<Exclude<ShopReason, "other">, string>> = {
  repair: "Their roaster is being repaired.",
  illness: "Somebody in the shop is ill.",
  green_late: "The green coffee did not arrive in time.",
  bad_batch: "This batch did not turn out the way it should.",
};
export function sentenceFor(reason: ShopReason, own: string | null): string {
  if (reason !== "other") return REASONS[reason];
  const words = own?.trim() ?? "";
  if (words.length < 3 || words.length > 280) throw new Refused("invalid_request", { field: "note" });
  return words;
}

async function ordersIn(tx: Tx, m: Member, roastId: string) {
  const roast = await tx.roasts.get(roastId);
  if (roast.roasteryId !== m.shopId) throw new NotFound("roast");
  return { roast, orders: await tx.orders.ofRoast(roastId, ["placed", "scheduled"]) };
}

/**
 * "All roasted", or only some coffees (Web 7.5, 7.17). An order is roasted when all its bags are, also those of another roast. The customer hears it
 * ten minutes later, so an undo comes first.
 */
export const makeRoasted =
  ({ unit, clock }: ShopDeps) =>
  (
    m: Member,
    roastId: string,
    productIds: readonly string[] | null,
    when: TapTime & {
      /** Pressed after midnight, or on the next morning: this day stands on every bag. */
      readonly on?: PlainDate;
    } = {},
  ): Promise<{ readonly orders: number }> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const at = tappedAt(now, when);
      const { roast, orders } = await ordersIn(tx, m, roastId);
      const zone = (orders[0]?.shop ?? (await tx.roasts.shopOf(roastId))).timeZone;
      const state = roastNow({
        on: roast.roastOn,
        today: localTime(now, zone).day,
        orderBy: roast.orderBy,
        now,
        isClosed: roast.status === "closed",
        roastedAt: roast.roastedAt,
      });
      if (roast.status === "cancelled" || !canBeRoasted(state)) throw new Refused("changed_meanwhile");
      const today = when.on ?? localTime(at, zone).day;
      // The day finds the people of a bad batch. Once its own day is over nobody can guess it, so somebody has to say it.
      const isGuess = !when.on && today > roast.roastOn;
      const newest = localTime(now, zone).day;
      const threeAgo = addDays(newest, -3);
      const oldest = roast.roastOn < threeAgo ? roast.roastOn : threeAgo;
      if (isGuess || today < oldest || today > newest) throw new Refused("invalid_request", { field: "on" });
      let done = 0;
      let left = 0;
      // A set is roasted when all of it is.
      const isDone = (i: OrderItem) =>
        productIds === null || coffeesIn(i).every((id) => productIds.includes(id));
      // A roast that was stopped on its planned day keeps its bags, whatever day somebody says now: their people know it already.
      const say = async (i: OrderItem) => {
        const isStopped = today !== roast.roastOn && (await tx.stops.isStopped(i.productId, roast.roastOn));
        await tx.orders.changeItem(i.id, {
          roastedOn: isStopped ? roast.roastOn : today,
          saidRoastedAt: at,
        });
      };
      // Bags that left before anybody pressed this have a day that we could guess (`withRoastDays`). Now somebody says the true one. Whoever had a bag
      // before that day has none of this roast.
      for (const order of await tx.orders.ofRoast(roast.id, LEFT_ALREADY)) {
        if (localTime(order.readyAt ?? order.statusSince, zone).day < today) continue;
        for (const item of order.items.filter((i) => isDone(i) && leftUnsaid(i, roast.id))) await say(item);
      }
      for (const order of orders) {
        // Nobody has said where this gift goes, and its roast was moved into this one. It waits for the next one, as when orders close.
        if (order.waitsForAddress) {
          await giftWaits(tx, order, now);
          continue;
        }
        const waiting = madeIn(order, roast.id);
        const now_ = waiting.filter(isDone);
        for (const item of now_) await say(item);
        if (now_.length < waiting.length) left += 1;
        // Another bag of it is still to come, from this roast or from a later one.
        if (now_.length === 0 || order.items.some((i) => isAwaited(i) && !now_.includes(i))) continue;
        const to = may(order, "roast", "roastery", now);
        await tx.orders.step(order, { to, event: "roasted", at, by: byMember(m) });
        await tx.outbox.add(
          { kind: "email", email: "just_roasted", about: { orderId: order.id, at: at.toISOString() } },
          heardAt(now, at, UNDO_MINUTES),
        );
        done += 1;
      }
      const said = { roastId: roast.id, of: productIds, on: today, at };
      const forCafes = await tx.wholesale.sayRoasted(said);
      const ownLeft = await tx.roasts.sayOwn(said);
      // It was stopped before somebody pressed this.
      await joinStops(tx, now);
      await joinStopsOfBusinesses(tx, forCafes.coffees, today, now);
      if (left === 0 && forCafes.left === 0 && ownLeft === 0)
        await tx.roasts.set(roast.id, { status: "roasted", roastedAt: at, roastedBy: m.userId });
      if (done > 0) {
        const about = { roastId: roast.id, at: at.toISOString() };
        await changed(tx, m, null, "roasted", about, heardAt(now, at, UNDO_MINUTES));
      }
      return { orders: done };
    });

/** On the shelf, with the mail or at home: nobody waits for its roast anymore. */
const LEFT_ALREADY: readonly OrderStatus[] = ["ready", "shipped", "fulfilled", "expired", "refunded"];
/** It has the day of this roast, or an older one, and nobody has said so. */
const leftUnsaid = (i: OrderItem, roastId: string): boolean =>
  i.roastId === roastId && i.roastedOn !== null && i.saidRoastedAt === null;

/** Within ten minutes. Nobody has heard of it yet. */
export const makeUndoRoasted =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, roastId: string, when: TapTime = {}): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const pressed = undoneAt(now, when);
      const roast = await tx.roasts.get(roastId);
      if (roast.roasteryId !== m.shopId) throw new NotFound("roast");
      const { since, until } = takenBackBy(pressed, UNDO_MINUTES);
      const isBack = (said: Date | null): boolean => said !== null && said >= since && said <= until;
      let back = 0;
      let stopped = false;
      for (const order of await tx.orders.ofRoast(roastId, ["placed", "scheduled", "roasted"])) {
        // "Only the Rwanda" of an hour ago stays, because its people know it. So does a bag from another roast, and a coffee that was stopped
        // in these ten minutes: its people have heard that they get a new bag or their money.
        const held = await tx.stops.heldBack(order.id);
        const mine = order.items.filter(
          (i) => i.roastId === roast.id && isBack(i.saidRoastedAt) && !held.includes(i.id),
        );
        stopped ||= held.length > 0;
        if (mine.length === 0) continue;
        for (const item of mine)
          await tx.orders.changeItem(item.id, { roastedOn: null, saidRoastedAt: null });
        back += 1;
        if (order.status !== "roasted") continue;
        const to = may(order, "undo_roast", "roastery", pressed);
        await tx.orders.step(order, { to, event: "undone", at: now, by: byMember(m) });
      }
      // Nobody has said the day of these anymore, so the planned one stands on them again. Not if that day was stopped: then their people know it.
      for (const order of await tx.orders.ofRoast(roastId, LEFT_ALREADY)) {
        const held = await tx.stops.heldBack(order.id);
        for (const item of order.items)
          if (item.roastId === roast.id && isBack(item.saidRoastedAt) && !held.includes(item.id))
            await tx.orders.changeItem(item.id, { roastedOn: roast.roastOn, saidRoastedAt: null });
      }
      back += await tx.wholesale.takeRoastedBack({ roastId, since, until });
      back += await tx.roasts.takeOwnBack({ roastId, since, until });
      if (back === 0 && (stopped || !isBack(roast.roastedAt))) throw new Refused("too_late");
      if (roast.status === "roasted")
        await tx.roasts.set(roast.id, {
          status: roast.orderBy > now ? "open" : "closed",
          roastedAt: null,
          roastedBy: null,
        });
    });

export interface NewDay {
  readonly on: PlainDate;
  readonly reason: ShopReason;
  readonly note: string | null;
}

/**
 * A roast moves (Web 8.19), with everything that is in it. If some of it is made already, that stays with its day, and only the rest moves. Everybody
 * whose day it is hears it, and may take the money instead. Whoever waits for a later roast anyway ("one trip") gets the coffee on the same day as
 * before. Returns how many hear it.
 */
export const makeMoveRoast =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, roastId: string, to: NewDay): Promise<{ readonly orders: number }> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const { roast, orders } = await ordersIn(tx, m, roastId);
      if (roast.status === "roasted" || roast.status === "cancelled") throw new Refused("changed_meanwhile");
      const shopSays = sentenceFor(to.reason, to.note);
      const shop = orders[0]?.shop ?? (await tx.roasts.shopOf(roastId));
      const today = localTime(now, shop.timeZone).day;
      if (to.on < today || to.on === roast.roastOn) throw new Refused("invalid_request", { field: "on" });
      const times = timesOn(roast, to.on, shop);
      // There may be a roast on that day already. Then the bags go into that one.
      const there = await tx.roasts.on(m.shopId, to.on);
      if (there?.status === "roasted") throw new Refused("invalid_request", { field: "on", why: "roasted" });
      const someStays = await tx.roasts.isMade(roast.id);
      const target =
        there ??
        (await tx.roasts.move(roast.id, {
          roastOn: to.on,
          orderBy: later(times.orderBy, now),
          pickupFrom: times.pickupFrom,
          boxesLeaveAt: times.boxesLeaveAt,
          reason: to.reason === "bad_batch" ? "other" : to.reason,
          note: to.reason === "other" || to.reason === "bad_batch" ? shopSays : null,
          at: now,
          someStays,
        }));
      let told = 0;
      for (const order of orders) {
        const mine = madeIn(order, roast.id);
        if (mine.length === 0) continue;
        const day = await moveBags(
          tx,
          order,
          new Map(mine.map((i) => [i.id, target.id])),
          byMember(m),
          now,
          shopSays,
        );
        if (!day) continue;
        await askAboutNewDay(tx, order, {
          from: order.roastOn ?? roast.roastOn,
          to: day.roastOn,
          pickupFrom: day.pickupFrom,
          shopSays,
          now,
        });
        told += 1;
      }
      if (target.id !== roast.id) await leaves(tx, roast.id, { to: target.id, someStays, by: m.userId, now });
      return { orders: told };
    });

/** Everything that is not made leaves this roast. With nothing made it does not happen at all. */
async function leaves(
  tx: Tx,
  roastId: string,
  o: {
    readonly to: string | null;
    readonly someStays: boolean;
    readonly by: string;
    readonly now: Date;
  },
): Promise<void> {
  if (o.to || o.someStays) await tx.roasts.restOf(roastId, o.to);
  if (o.someStays) await tx.roasts.set(roastId, { status: "roasted", roastedAt: o.now, roastedBy: o.by });
  else await tx.roasts.callOff(roastId, o.to ? "moved" : "called_off");
}

/** "It moved two days." No answer is a yes once. The second time the money goes back (16 CFR 435.2). */
async function askAboutNewDay(
  tx: Tx,
  order: OrderRecord,
  o: { from: PlainDate; to: PlainDate; pickupFrom: Date; shopSays: string; now: Date },
): Promise<void> {
  const asked = await tx.choices.asked(order.id);
  // Only one question can be open. If another roast of this order was called off, that question comes again after this one.
  const open = await tx.choices.openOf(order.id);
  const missing = missingIn(open).join(",");
  const after = missing
    ? { askNext: missing, says: open?.shopSays ?? "", gone: open?.offers.gone ?? "" }
    : {};
  await tx.choices.close(order.id, "outdated", o.now);
  const oldEvening = eveningOf(o.from, order.shop.timeZone);
  const dayFromNow = new Date(o.now.getTime() + 24 * 3_600_000);
  await tx.choices.open(order, {
    kind: "moved",
    options: CHOICES.moved.options,
    withoutAnswer: whenSilent("moved", { asked, daysLater: daysBetween(o.from, o.to) }),
    answerBy: oldEvening > dayFromNow ? oldEvening : dayFromNow,
    shopSays: o.shopSays,
    offers: { from: o.from, roastOn: o.to, pickupFrom: o.pickupFrom.toISOString(), ...after },
    at: o.now,
  });
  await tx.outbox.add({
    kind: "email",
    email: "roast_moved",
    about: { orderId: order.id, from: o.from, at: o.now.toISOString() },
  });
}

/** The shop cannot make these bags (Web 7.9). The customer picks: the next roast, a similar coffee, or the money. */
export const makeCannotMake =
  ({ unit, clock }: ShopDeps) =>
  (
    m: Member,
    number: string,
    o: {
      readonly itemIds: readonly string[] | null;
      readonly reason: ShopReason;
      readonly note: string | null;
    },
  ): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const order = await orderAt(tx, m, number);
      await askWhatInstead(tx, order, o.itemIds, sentenceFor(o.reason, o.note), clock.now());
    });

/** A roast is called off: nobody gets coffee from it. */
export const makeCancelRoast =
  ({ unit, clock }: ShopDeps) =>
  (
    m: Member,
    roastId: string,
    o: {
      readonly productIds: readonly string[] | null;
      readonly reason: ShopReason;
      readonly note: string | null;
    },
  ): Promise<{ readonly orders: number }> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const { roast, orders } = await ordersIn(tx, m, roastId);
      const shopSays = sentenceFor(o.reason, o.note);
      let asked = 0;
      for (const order of orders) {
        const items = madeIn(order, roast.id).filter(
          (i) => o.productIds === null || coffeesIn(i).some((id) => o.productIds?.includes(id)),
        );
        if (items.length === 0) continue;
        await askWhatInstead(
          tx,
          order,
          items.map((i) => i.id),
          shopSays,
          now,
        );
        asked += 1;
      }
      if (o.productIds === null)
        await leaves(tx, roast.id, {
          to: null,
          someStays: await tx.roasts.isMade(roast.id),
          by: m.userId,
          now,
        });
      // Nobody can order it for this roast anymore, also while orders are still open.
      else for (const id of o.productIds) await leaveOut(tx, roast.id, id, m.userId, now);
      return { orders: asked };
    });

export async function orderAt(tx: Tx, m: Member, number: string): Promise<OrderRecord> {
  const order = await tx.orders.get({ number });
  // A person can be a customer of another shop. Here only the orders of this one count.
  if (order.shop.id !== m.shopId) throw new NotFound("order");
  return order;
}

/** "Ready": the bag stands on the shelf with a name on it, and the seven days start (Web 7.1). */
export const makeMarkReady =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, number: string, when: TapTime = {}): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const at = tappedAt(now, when);
      const whole = await orderAt(tx, m, number);
      // Somebody else was faster, or they have it already.
      if (whole.status === "ready" || (when.ago && whole.status === "fulfilled")) return;
      const order = await withoutTheMissing(tx, whole, now);
      const to = may(order, "mark_ready", "roastery", now);
      await mayLeaveTheShop(tx, order);
      const today = localTime(at, order.shop.timeZone).day;
      await tx.orders.step(order, {
        to,
        event: "ready",
        at,
        by: byMember(m),
        change: {
          readyAt: at,
          holdUntil: holdUntil(today, order.shop.market.holdDays, openDaysOf(order.shop)),
        },
      });
      // Whoever was asked "wait, or the money back?" has the answer now.
      await tx.choices.close(order.id, "outdated", now);
      // A tap on the wrong name can be taken back before anybody hears of it, and nobody is woken up by a bag of coffee. An owner who tries
      // it out sits there and waits for the email.
      const morning = firstNewsAt(now, order.shop.timeZone) ?? now;
      await tx.outbox.add(
        { kind: "email", email: "ready", about: { orderId: order.id, at: at.toISOString() } },
        order.isTest ? now : later(morning, heardAt(now, at, UNDO_READY_MINUTES)),
      );
    });

/** The wrong name, within two minutes. Nobody has heard of it. */
export const makeUndoReady =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, number: string, when: TapTime = {}): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const order = await orderAt(tx, m, number);
      if (order.status === "roasted" || order.status === "placed") return;
      await tx.orders.step(order, {
        to: may(order, "undo_ready", "roastery", tappedAt(now, when)),
        event: "undone",
        at: now,
        by: byMember(m),
        note: "ready",
        change: { readyAt: null, holdUntil: null },
      });
    });

export interface HandOver extends TapTime {
  /** "count": nobody saw it, but the count before closing says that the bag is gone (roasters 2.9). */
  readonly proof: "name" | "code" | "qr" | "count";
  /** No code at hand, but a photo ID with the name of the order (Web 7.11). */
  readonly idSeen?: boolean;
  /** What the customer showed. */
  readonly code: string | null;
  /** The website says when it was pressed. The app says how long ago (`ago`). */
  readonly at: Date | null;
  /** The device had no signal, so nobody could check the code, and the bag is gone. If it was wrong, the shop hears it (rule 49). */
  readonly unchecked?: true;
}

/** The bag is in the customer's hands. The money of the shop is released to its next payout. */
export const makeHandOver =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, number: string, o: HandOver): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const at = o.at && o.at < now ? o.at : tappedAt(now, o);
      if (now.getTime() - at.getTime() > OLDEST_TAP_HOURS * 3_600_000) throw new Refused("too_late");
      await handOverOne(tx, m, await orderAt(tx, m, number), o, at, now);
    });

/**
 * One person, several bags: one tap (roasters 3.18). All of them, or none. It returns those that somebody else had handed over before, while this
 * tap waited for a signal: perhaps this person got a bag that belongs to somebody else (10.2).
 */
export const makeHandOverMany =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, numbers: readonly string[], o: HandOver): Promise<readonly string[]> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const orders: OrderRecord[] = [];
      for (const number of [...numbers].sort()) orders.push(await orderAt(tx, m, number));
      // Every order has its own code. Whoever shows the one of the first bag is the one who has bought the others, too.
      let shown: OrderRecord | null = null;
      for (const order of orders)
        if (!shown && o.code !== null && (await tx.orders.codeIs(order.id, o.code))) shown = order;
      const twice: string[] = [];
      for (const order of orders) {
        const isTheirs = shown !== null && shown !== order && personOf(order) === personOf(shown);
        const how = isTheirs ? { ...o, code: null, isKnown: true as const } : o;
        if ((await handOverOne(tx, m, order, how, tappedAt(now, o), now)) === "twice")
          twice.push(order.number);
      }
      return twice;
    });

/** It has waited for a signal for longer than this. What the tablet did not know then is nobody's fault. */
const WAITED_SECONDS = 60;
export const hasWaited = (now: Date, at: Date): boolean =>
  now.getTime() - at.getTime() > WAITED_SECONDS * 1000;

async function handOverOne(
  tx: Tx,
  m: Member,
  whole: OrderRecord,
  /** isKnown: they have shown the code of another bag of theirs. */
  o: HandOver & { readonly isKnown?: true },
  at: Date,
  now: Date,
): Promise<"done" | "twice"> {
  const isLate = hasWaited(now, at);
  if (whole.neverLeft) {
    // Another bag comes for this one, so it stays here. Unless it was gone before somebody asked for a new one.
    if (!isLate) throw new Refused("too_late", { why: "replaced" });
    await tx.orders.step(whole, {
      to: may(whole, "gave_before", "roastery", now),
      event: "handed_over",
      at,
      by: byMember(m),
      proof: o.proof,
      change: { fulfilledAt: at },
    });
    return "done";
  }
  if (whole.status === "fulfilled") return isLate ? "twice" : "done";
  // The bag is gone, and its coffee was stopped in the meantime. Then the customer hears once more what is wrong with it.
  const isStopped = await tx.stops.whyHeldBack(whole.id);
  if (isStopped && !isLate) await mayLeaveTheShop(tx, whole);
  const isWrong = o.code !== null && !(await tx.orders.codeIs(whole.id, o.code));
  if (isWrong && !o.unchecked) throw new Refused("code_wrong");
  if (
    !o.unchecked &&
    !o.isKnown &&
    o.code === null &&
    !o.idSeen &&
    o.proof !== "count" &&
    (await tx.orders.needsCode(whole.id))
  )
    throw new Refused("code_wrong", { needs: "code" });
  const all = await withoutTheMissing(tx, whole, now);
  // Whoever hears of the stop only now may have given both bags away.
  const order = isStopped && isLate ? all : await withoutTheStopped(tx, all, now);
  const to = may(order, "hand_over", "roastery", now);
  await tx.orders.step(order, {
    to,
    event: "handed_over",
    at,
    by: byMember(m),
    proof: isWrong ? "name" : o.proof,
    ...(o.idSeen ? { note: "Photo ID" } : isWrong ? { note: "Wrong code" } : {}),
    change: { fulfilledAt: at },
  });
  if (isWrong) await changed(tx, m, order, "code_was_wrong");
  if (!order.isTest) await tx.orders.release(order.id, at);
  await tx.choices.close(order.id, "outdated", now);
  await nobodyWaitsFor(tx, order, now, m.userId);
  await tx.friends.end(order.id, at);
  if (isStopped && isLate) {
    await tx.stops.gaveAway(order.id, true);
    await tx.outbox.add({
      kind: "email",
      email: isStopped.kind === "safety" ? "do_not_drink" : "batch_not_right",
      about: { orderId: order.id, stopId: isStopped.stopId, again: "handed_over" },
    });
  }
  await tx.outbox.add({
    kind: "email",
    email: "picked_up",
    about: { orderId: order.id, at: at.toISOString() },
  });
  return "done";
}

/** A wrong tap, within ten minutes (Web 7.18). */
export const makeUndoHandOver =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, number: string, when: TapTime = {}): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const order = await orderAt(tx, m, number);
      const to = may(order, "undo_hand_over", "roastery", undoneAt(now, when));
      const today = localTime(now, order.shop.timeZone).day;
      await tx.friends.goesOn(order.id);
      // It did not leave, so its roast still has to make it.
      for (const item of order.items.filter((i) => i.roastId && leftUnsaid(i, i.roastId)))
        await tx.orders.changeItem(item.id, { roastedOn: null });
      await tx.stops.gaveAway(order.id, false);
      await tx.orders.step(order, {
        to,
        event: "undone",
        at: now,
        by: byMember(m),
        change: {
          fulfilledAt: null,
          holdUntil: order.holdUntil ?? holdUntil(today, order.shop.market.holdDays, openDaysOf(order.shop)),
        },
      });
      await tx.orders.takeBackRelease(order.id);
      await tx.outbox.add({
        kind: "email",
        email: "ready",
        about: { orderId: order.id, again: "wrong_tap", at: now.toISOString() },
      });
    });

/** A new bag for one that went wrong stands on the shelf already, so nobody waits for a roast (Web 7.13). */
export const makeFromShelf =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, number: string): Promise<void> =>
    unit.run(whoIs(m), async (tx) => {
      const now = clock.now();
      const order = await orderAt(tx, m, number);
      const to = may(order, "from_shelf", "roastery", now);
      const today = localTime(now, order.shop.timeZone).day;
      for (const item of order.items) {
        const roastedOn = await tx.roasts.lastOf(item.productId, coffeesIn(item));
        // What stands there is from a roast that was stopped, often the one that this bag comes for. So they wait for the next one.
        if (!roastedOn) throw new Refused("too_late", { why: "batch_stopped" });
        await tx.orders.changeItem(item.id, { roastId: null, roastedOn });
      }
      await tx.orders.step(order, {
        to,
        event: "changed",
        at: now,
        by: byMember(m),
        note: "from_shelf",
        change: {
          roastId: null,
          roastOn: null,
          changeUntil: null,
          ...(order.fulfillment === "shipping"
            ? { arrives: await arrivesAt(tx, order, today), leavesOn: today }
            : { readyBy: shelfPromise(order.shop, now) }),
        },
      });
    });
