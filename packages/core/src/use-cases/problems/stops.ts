import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { CHOOSE_DAYS } from "../../shared/limits";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import type { MenuShop } from "../menu";
import { allOf, oneByOne } from "../one-by-one";
import { byCustomer } from "../orders/customer";
import { isFineForThem, stoppedItems } from "../orders/held";
import { coffeesIn } from "../orders/in-a-set";
import { may } from "../orders/may";
import {
  endWithMoneyBack,
  giveMoneyBack,
  isWithTheBank,
  openBags,
  openLines,
  priceOfBags,
} from "../orders/money-back";
import { isComingBack, secondPostageBack } from "../orders/moving";
import type { Member } from "../orders/shop";
import type { By, OrderItem, OrderRecord, Tx } from "../tx";
import { stopForBusinesses } from "../wholesale/stopped";
import { joinStops } from "./join-stops";
import { endIfSettled, makeNewBag, newBagsFor } from "./solve";

// A whole roast of one coffee is not right (docs/PROBLEMS.md, part 4; Web 14.3, 14.4, 10.25, 3.34, 3.36). The bags leave
// the shelf in the same transaction. Whoever has one chooses a new bag or the money, and silence means the money.

export type StopKind = "quality" | "safety";
/** Why a report stopped a whole roast by itself. */
export type StopReason = "something_in_it" | "felt_ill" | "mold";

export interface StopRecord {
  readonly id: string;
  readonly shopId: string;
  readonly productId: string;
  readonly roastedOn: PlainDate;
  readonly kind: StopKind;
  readonly message: string;
  readonly stoppedAt: Date;
  readonly toldAt: Date | null;
  readonly chooseBy: PlainDate | null;
  readonly reopenedAt: Date | null;
}

/** What was told, or the reason while nobody has told anything. */
export const whatIsTold = (s: {
  readonly message: string;
  readonly toldAt: Date | null;
}): { readonly message: string | null; readonly reason: StopReason | null } =>
  s.toldAt ? { message: s.message, reason: null } : { message: null, reason: s.message as StopReason };

export interface NewStop {
  readonly shop: MenuShop;
  readonly productId: string;
  readonly roastedOn: PlainDate;
  readonly batchNumbers?: readonly number[];
  readonly kind: StopKind;
  readonly by: "roastery" | "us" | "rule";
  readonly actor: string | null;
  /** What people read. A safety stop by the rule has only a word for the reason (`StopReason`), until one of us writes it. */
  readonly message: string;
  readonly now: Date;
  /** The device on which somebody of the shop has pressed it. */
  readonly session?: string;
}

/** Off the shelf at once. The rule does not write to people by itself: a phone rings, and one of us does (Web 10.25). */
export async function stopBatch(tx: Tx, o: NewStop): Promise<StopRecord> {
  const running = await tx.stops.running(o.productId, o.roastedOn, o.kind);
  // The rule can have stopped it a minute ago, and has told nobody yet.
  if (running) return o.by === "rule" ? running : tellPeople(tx, running, o.shop, o.message, o.now);
  const stop = await tx.stops.add(o);
  await tx.stops.takeOffShelf(o.productId, o.roastedOn);
  // The next person at the counter may be asking for it already.
  await tx.outbox.add({
    kind: "email",
    email: "do_not_hand_over",
    about: { stopId: stop.id, ...(o.session ? { notFor: o.session } : {}) },
  });
  // Nobody should drink it: that is for everybody who has a bag at home, also for somebody whose money went back long ago.
  const who = await tx.stops.whoHasIt(o.productId, o.roastedOn, { alsoRefunded: o.kind === "safety" });
  for (const { orderId, bags, open } of who) {
    // It is safe to drink, and they had their money or a new bag before. So they need not hear of it.
    if (open === 0 && o.kind === "quality") continue;
    await tx.stops.addOrder(stop.id, orderId, bags);
    await tx.orders.note(orderId, "batch_stopped", o.now, { kind: "system" }, o.kind);
    if (open === 0) await tx.stops.choose(stop.id, orderId, "settled", "time", o.now);
  }
  return o.by === "rule" ? stop : tellPeople(tx, stop, o.shop, o.message, o.now);
}

/**
 * What somebody reports is a bag, and in a set there are several coffees. Nobody knows yet which of them it was, so each of them stops,
 * also for whoever bought it alone. Once one of us knows, the others go back on sale (10.25).
 */
export async function stopBag(
  tx: Tx,
  item: Pick<OrderItem, "productId" | "madeOf" | "roastedOn">,
  o: Omit<NewStop, "productId" | "roastedOn">,
): Promise<StopRecord[]> {
  const { roastedOn } = item;
  if (!roastedOn) return [];
  const stops: StopRecord[] = [];
  for (const productId of coffeesIn(item)) stops.push(await stopBatch(tx, { ...o, productId, roastedOn }));
  return stops;
}

/**
 * Their own report has brought them the money for a bag of the stopped roast. If they have no other bag of it, there is nothing left to choose. With
 * another one they hear it like everybody, and choose for that one.
 */
export async function answeredByReport(
  tx: Tx,
  orderId: string,
  stops: readonly StopRecord[],
  now: Date,
): Promise<void> {
  const order = await tx.orders.get({ id: orderId });
  for (const stop of stops) {
    const isAll = openLines(stoppedItems(order, stop)).length === 0;
    if (isAll && !(await tx.stops.choiceOf(stop.id, orderId)))
      await tx.stops.choose(stop.id, orderId, "refund", "customer", now);
  }
}

export async function tellPeople(
  tx: Tx,
  stop: StopRecord,
  shop: MenuShop,
  message: string,
  now: Date,
): Promise<StopRecord> {
  if (stop.toldAt) return stop;
  const chooseBy = addDays(localTime(now, shop.timeZone).day, CHOOSE_DAYS[stop.kind]);
  await tx.stops.told(stop.id, { message, at: now, chooseBy });
  for (const { orderId } of await tx.stops.toTell(stop.id)) {
    await tx.outbox.add({
      kind: "email",
      email: stop.kind === "safety" ? "do_not_drink" : "batch_not_right",
      about: { orderId, stopId: stop.id },
    });
  }
  // A café would sell it on by the cup, so it hears the same.
  await stopForBusinesses(tx, stop, now);
  return { ...stop, message, toldAt: now, chooseBy };
}

export interface StopDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

export interface StopWish {
  readonly productId: string;
  readonly roastedOn: PlainDate;
  readonly batchNumbers: readonly number[];
  readonly kind: StopKind;
  readonly message: string;
}

/** "Stop it and tell 3 people" (Web 14.3). If nobody should drink it, our phone rings too. */
export const makeStopBatch =
  ({ unit, clock }: StopDeps) =>
  (m: Member, wish: StopWish): Promise<{ readonly stopId: string; readonly people: number }> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const [shop] = await tx.shopping.shops([m.shopId]);
      if (!shop) throw new NotFound("roastery");
      const message = wish.message.trim();
      if (message.length < 3) throw new Refused("invalid_request", { field: "message" });
      if (wish.roastedOn > localTime(now, shop.timeZone).day)
        throw new Refused("invalid_request", { field: "roastedOn" });
      const [coffee] = (await tx.shopping.menuOf(m.shopId)).filter((c) => c.id === wish.productId);
      // A set is no roast. The page names the coffees in it.
      if (!coffee || coffee.kind === "set") throw new NotFound("coffee");
      const stop = await stopBatch(tx, {
        ...wish,
        message,
        shop,
        by: "roastery",
        actor: m.userId,
        now,
        ...(m.session ? { session: m.session } : {}),
      });
      if (wish.kind === "safety") {
        await tx.outbox.add({ kind: "alarm", about: { what: "safety", stopId: stop.id } });
      }
      return { stopId: stop.id, people: (await tx.stops.toTell(stop.id)).length };
    });

/**
 * The coffee is fine again. What people were told stays a promise: whoever has not chosen still can, and silence still means the money.
 * Whoever was told not to drink it hears that it was a false alarm, and a café that has put it aside hears it in any case.
 */
export async function takeStopBack(tx: Tx, stop: StopRecord, now: Date): Promise<void> {
  await tx.stops.reopen(stop.id, now);
  if (!stop.toldAt) return;
  if (stop.kind === "safety") {
    for (const orderId of await tx.stops.whoWasTold(stop.id)) {
      const order = await tx.orders.get({ id: orderId });
      if (!(await isFineForThem(tx, order, { ...stop, reopenedAt: now }))) continue;
      await tx.outbox.add({ kind: "email", email: "false_alarm", about: { orderId, stopId: stop.id } });
    }
  }
  for (const { id } of await tx.wholesale.withCoffee(stop))
    await tx.outbox.add({
      kind: "email",
      email: "business_fine_again",
      about: { orderId: id, stopId: stop.id },
    });
}

/** "This coffee is fine again" (Web 14.4). Bags do not come back by themselves. */
export const makeReopenBatch =
  ({ unit, clock }: StopDeps) =>
  (who: Who, shopId: string, stopId: string): Promise<void> =>
    unit.run(who, async (tx) => {
      const stop = await tx.stops.get(stopId);
      if (stop.shopId !== shopId) throw new NotFound("stop");
      if (stop.reopenedAt) return;
      // Only we can open what nobody should drink (`makeOurStops`).
      if (stop.kind === "safety") throw new Refused("not_yours", { why: "safety" });
      await takeStopBack(tx, stop, clock.now());
    });

/** "settled": they had their money, or a new bag, before. */
export type AfterStop = "new_bag" | "refund" | "settled";
/** "other_roast": their bag was moved to another roast, or nobody can make it now. They never had it in their hands. */
export type StopChoice = AfterStop | "other_roast";

/** "Send me a new one instead", or the money (Web 3.34). */
export const makeChooseAfterStop =
  ({ unit, clock }: StopDeps) =>
  (who: Who, number: string, stopId: string, option: "new_bag" | "refund"): Promise<AfterStop> =>
    unit.run(who, async (tx) => {
      const order = await tx.orders.get({ number });
      return afterStop(tx, order, stopId, option, byCustomer(who), clock.now());
    });

async function afterStop(
  tx: Tx,
  order: OrderRecord,
  stopId: string,
  option: "new_bag" | "refund",
  by: By,
  now: Date,
): Promise<AfterStop> {
  const stop = await tx.stops.get(stopId);
  const who = by.kind === "system" ? "time" : "customer";
  const stopped = stoppedItems(order, stop);
  if (stopped.length === 0 && by.kind !== "system") throw new NotFound("stop");
  if (await tx.stops.choiceOf(stopId, order.id)) throw new Refused("too_late");
  const bad = openLines(stopped);
  if (bad.length === 0) {
    // They have told us themselves meanwhile, and got their money or a new bag for it. Or their order goes on without it.
    if (by.kind !== "system") throw new Refused("too_late", { why: "nothing_left" });
    await tx.stops.choose(stopId, order.id, "settled", "time", now);
    return "settled";
  }
  /** Nothing is left of the order that somebody still waits for. */
  const everything = order.items.every((i) => stopped.includes(i) || openBags(i) === 0);

  if (option === "new_bag") {
    const plan = await newBagsFor(tx, order, bad, now);
    if (plan) {
      await makeNewBag(tx, { order, plan, because: { stopId }, on: "roastery", now });
      // The shop pays the postage of the new one.
      if (isComingBack(order) && (await secondPostageBack(tx, order, "batch_stopped", now)))
        await tx.outbox.add({
          kind: "email",
          email: "refund",
          about: { orderId: order.id, because: "postage" },
        });
      await tx.stops.choose(stopId, order.id, "new_bag", who, now);
      await tx.orders.note(order.id, "batch_choice", now, by, "new_bag");
      await endIfSettled(tx, order, bad, "batch_choice", now);
      await tx.outbox.add({ kind: "email", email: "problem_solved", about: { orderId: order.id, stopId } });
      return "new_bag";
    }
  }

  if (everything) {
    await endWithMoneyBack(tx, order, {
      action: "refund",
      actor: "us",
      by,
      reason: "batch_stopped",
      undoesSale: true,
      now,
      note: "batch_stopped",
    });
  } else {
    may(order, "refund_part", "us", now);
    await giveMoneyBack(tx, {
      order,
      coffee: priceOfBags(bad),
      bags: bad,
      postageToo: false,
      reason: "batch_stopped",
      undoesSale: true,
      by: who === "time" ? "rule" : "customer",
      now,
    });
    await tx.orders.note(order.id, "refunded", now, by, "batch_stopped");
  }
  await tx.stops.choose(stopId, order.id, "refund", who, now);
  const part = everything ? {} : { items: bad.map((b) => b.item.id).join(",") };
  await tx.outbox.add({ kind: "email", email: "refund", about: { orderId: order.id, stopId, ...part } });
  return "refund";
}

/** Somebody can also have joined late. After these days nobody looks for a letter that was not opened. */
const WRITE_AGAIN_DAYS = 7;

/**
 * Whoever has a bag of a stopped roast that nobody knew of hears it. And at 8:00 am: who did not open the email gets it once more, and whoever said
 * nothing in time gets the money.
 */
export const makeFollowUpStops =
  ({ unit, clock }: StopDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    await unit.run(SYSTEM, (tx) => joinStops(tx, now));
    return allOf(
      () => writeOnceMore({ unit, clock }),
      () => giveMoneyToSilent({ unit, clock }),
    );
  };

const isMorning = (now: Date, timeZone: string): boolean => localTime(now, timeZone).minutes >= 8 * 60;

/** The money is no reason to stop warning somebody. So this asks who has not opened the letter, and not what they get. */
async function writeOnceMore({ unit, clock }: StopDeps): Promise<number> {
  const now = clock.now();
  const since = new Date(now.getTime() - WRITE_AGAIN_DAYS * 86_400_000);
  return oneByOne(await unit.run(SYSTEM, (tx) => tx.stops.notOpened(since)), (w) => {
    const isNextDay = localTime(now, w.timeZone).day > localTime(w.toldAt, w.timeZone).day;
    if (!isNextDay || !isMorning(now, w.timeZone)) return Promise.resolve(0);
    return unit.run(SYSTEM, async (tx) => {
      if (!(await tx.once(`stop:${w.stopId}:${w.orderId}:again`))) return 0;
      const email = w.kind === "safety" ? "do_not_drink" : "batch_not_right";
      const about = { orderId: w.orderId, stopId: w.stopId, again: "yes" };
      await tx.outbox.add({ kind: "email", email, about });
      return 1;
    });
  });
}

async function giveMoneyToSilent({ unit, clock }: StopDeps): Promise<number> {
  const now = clock.now();
  return oneByOne(await unit.run(SYSTEM, (tx) => tx.stops.waiting()), (w) => {
    const { day } = localTime(now, w.timeZone);
    const isOver = day > w.chooseBy || (w.kind === "safety" && day === w.chooseBy);
    if (!isOver || !isMorning(now, w.timeZone)) return Promise.resolve(0);
    return unit.run(SYSTEM, async (tx) => {
      const order = await tx.orders.get({ id: w.orderId });
      // Chosen in the same minute. Any other no is a mistake of ours, and somebody waits for their money, so it is never swallowed.
      if (await tx.stops.choiceOf(w.stopId, w.orderId)) return 0;
      // Their bank decides about the money first. If they get it there, nothing is open anymore (`endAtTheBank`).
      const isOpen = openLines(stoppedItems(order, await tx.stops.get(w.stopId))).length > 0;
      if (isOpen && (await isWithTheBank(tx, order))) return 0;
      await afterStop(tx, order, w.stopId, "refund", { kind: "system" }, now);
      return 1;
    });
  });
}
