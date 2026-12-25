import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import type { MenuShop } from "../menu";
import { byCustomer } from "../orders/customer";
import { coffeesIn } from "../orders/in-a-set";
import { may } from "../orders/may";
import { endWithMoneyBack, giveMoneyBack } from "../orders/money-back";
import type { Member } from "../orders/shop";
import type { By, OrderItem, OrderRecord, Tx } from "../tx";
import { makeNewBag, moneyFor, newBagFor } from "./solve";

// A whole roast of one coffee is not right (docs/PROBLEMS.md, part 4; Web 14.3, 14.4, 10.25, 3.34, 3.36). The bags leave
// the shelf in the same transaction. Whoever has one chooses a new bag or the money, and silence means the money.

export type StopKind = "quality" | "safety";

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

/** So long people can choose. After a safety stop the money goes back on the next day. */
const CHOOSE_DAYS: Readonly<Record<StopKind, number>> = { quality: 7, safety: 1 };

export interface NewStop {
  readonly shop: MenuShop;
  readonly productId: string;
  readonly roastedOn: PlainDate;
  readonly batchNumbers?: readonly number[];
  readonly kind: StopKind;
  readonly by: "roastery" | "us" | "rule";
  readonly actor: string | null;
  /** What people read. A safety stop by the rule has only a word for the reason, until one of us writes it. */
  readonly message: string;
  readonly now: Date;
  /** This order has its money back already, because its report started the stop. */
  readonly alreadySolved?: string;
}

/** Off the shelf at once. The rule does not write to people by itself: a phone rings, and one of us does (Web 10.25). */
export async function stopBatch(tx: Tx, o: NewStop): Promise<StopRecord> {
  const running = await tx.stops.running(o.productId, o.roastedOn, o.kind);
  if (running) return running;
  const stop = await tx.stops.add(o);
  await tx.stops.takeOffShelf(o.productId, o.roastedOn);
  for (const { orderId, bags } of await tx.stops.whoHasIt(o.productId, o.roastedOn)) {
    await tx.stops.addOrder(stop.id, orderId, bags);
    await tx.orders.note(orderId, "batch_stopped", o.now, { kind: "system" }, o.kind);
    if (orderId === o.alreadySolved) await tx.stops.choose(stop.id, orderId, "refund", "customer", o.now);
  }
  return o.by === "rule" ? stop : tellPeople(tx, stop, o.shop, o.message, o.now);
}

async function tellPeople(
  tx: Tx,
  stop: StopRecord,
  shop: MenuShop,
  message: string,
  now: Date,
): Promise<StopRecord> {
  if (stop.toldAt) return stop;
  const chooseBy = addDays(localTime(now, shop.timeZone).day, CHOOSE_DAYS[stop.kind]);
  await tx.stops.told(stop.id, { message, at: now, chooseBy });
  for (const { orderId } of await tx.stops.undecided(stop.id)) {
    await tx.outbox.add({
      kind: "email",
      email: stop.kind === "safety" ? "do_not_drink" : "batch_not_right",
      about: { orderId, stopId: stop.id },
    });
  }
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
      if (!coffee) throw new NotFound("coffee");
      const stop = await stopBatch(tx, { ...wish, message, shop, by: "roastery", actor: m.userId, now });
      if (wish.kind === "safety") {
        await tx.outbox.add({ kind: "alarm", about: { what: "safety", stopId: stop.id } });
      }
      return { stopId: stop.id, people: (await tx.stops.undecided(stop.id)).length };
    });

/** "Tell 3 people now" (Web 10.25). Who of us pressed it stands in the change log, which the API writes. */
export const makeTellPeople =
  ({ unit, clock }: StopDeps) =>
  (stopId: string, message: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const stop = await tx.stops.get(stopId);
      if (stop.reopenedAt) throw new Refused("too_late");
      if (message.trim().length < 3) throw new Refused("invalid_request", { field: "message" });
      const [shop] = await tx.shopping.shops([stop.shopId]);
      if (!shop) throw new NotFound("roastery");
      await tellPeople(tx, stop, shop, message.trim(), now);
    });

/** "This coffee is fine again" (Web 14.4), or "It was a mistake" (10.25). Bags do not come back by themselves. */
export const makeReopenBatch =
  ({ unit, clock }: StopDeps) =>
  (who: Who, shopId: string | null, stopId: string): Promise<void> =>
    unit.run(who, async (tx) => {
      const stop = await tx.stops.get(stopId);
      if (shopId !== null && stop.shopId !== shopId) throw new NotFound("stop");
      if (stop.reopenedAt) return;
      // Only we can open what nobody should drink.
      if (shopId !== null && stop.kind === "safety") throw new Refused("not_yours", { why: "safety" });
      await tx.stops.reopen(stopId, clock.now());
    });

/** The bags of this order that are from the stopped roast. */
export const stoppedItems = (order: OrderRecord, stop: StopRecord): OrderItem[] =>
  order.items.filter((i) => coffeesIn(i).includes(stop.productId) && i.roastedOn === stop.roastedOn);

/** "Send me a new one instead", or the money (Web 3.34). */
export const makeChooseAfterStop =
  ({ unit, clock }: StopDeps) =>
  (who: Who, number: string, stopId: string, option: "new_bag" | "refund"): Promise<"new_bag" | "refund"> =>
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
): Promise<"new_bag" | "refund"> {
  const stop = await tx.stops.get(stopId);
  const who = by.kind === "system" ? "time" : "customer";
  const bad = stoppedItems(order, stop);
  if (bad.length === 0) throw new NotFound("stop");
  if (await tx.stops.choiceOf(stopId, order.id)) throw new Refused("too_late");
  const everything = bad.length === order.items.length;
  const inTheShop = ["placed", "roasted", "ready", "expired"].includes(order.status);

  if (option === "new_bag") {
    const plans = [];
    for (const item of bad) plans.push(await newBagFor(tx, order, { item, bags: item.quantity }, now));
    const items = plans.flatMap((p) => p?.items ?? []);
    const last = plans
      .filter((p) => p !== null)
      .sort((a, b) => (a.roast.roastOn < b.roast.roastOn ? 1 : -1))[0];
    if (last && items.length === bad.length) {
      await makeNewBag(tx, { order, plan: { ...last, items }, because: { stopId }, on: "roastery", now });
      await tx.stops.choose(stopId, order.id, "new_bag", who, now);
      await tx.orders.note(order.id, "batch_choice", now, by, "new_bag");
      if (everything && inTheShop) {
        // Its bag never leaves the shop. The new one is an order of its own, so this one is over.
        await tx.orders.step(order, {
          to: may(order, "replace", "us", now),
          event: "batch_choice",
          at: now,
          by: { kind: "system" },
          note: "replaced",
        });
        await tx.orders.release(order.id, now);
        await tx.choices.close(order.id, "outdated", now);
      }
      await tx.outbox.add({ kind: "email", email: "problem_solved", about: { orderId: order.id, stopId } });
      return "new_bag";
    }
  }

  let coffee = 0;
  for (const item of bad) coffee += item.price * item.quantity;
  const back = await moneyFor(tx, order, { item: null, bags: 1 }, "bad_smell_or_mold");
  if (everything && back.postageToo && !order.newBag) {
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
      coffee: coffee as typeof back.coffee,
      postageToo: false,
      reason: "batch_stopped",
      undoesSale: true,
      by: who === "time" ? "rule" : "customer",
      now,
    });
    await tx.orders.note(order.id, "refunded", now, by, "batch_stopped");
  }
  await tx.stops.choose(stopId, order.id, "refund", who, now);
  await tx.outbox.add({ kind: "email", email: "refund", about: { orderId: order.id, stopId } });
  return "refund";
}

/** 8:00 am. Who did not open the email gets it once more, and whoever said nothing in time gets the money. */
export const makeFollowUpStops =
  ({ unit, clock }: StopDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const waiting = await unit.run(SYSTEM, (tx) => tx.stops.waiting());
    let done = 0;
    for (const w of waiting) {
      const { day, minutes } = localTime(now, w.timeZone);
      if (minutes < 8 * 60) continue;
      if (day > w.chooseBy || (w.kind === "safety" && day === w.chooseBy)) {
        await unit.run(SYSTEM, async (tx) => {
          const order = await tx.orders.get({ id: w.orderId });
          try {
            await afterStop(tx, order, w.stopId, "refund", { kind: "system" }, now);
            done += 1;
          } catch (error) {
            // Chosen in the same minute, or nothing is left to give back.
            if (!(error instanceof Refused)) throw error;
          }
        });
      } else if (!w.read && day > localTime(w.toldAt, w.timeZone).day) {
        await unit.run(SYSTEM, async (tx) => {
          if (!(await tx.once(`stop:${w.stopId}:${w.orderId}:again`))) return;
          await tx.outbox.add({
            kind: "email",
            email: w.kind === "safety" ? "do_not_drink" : "batch_not_right",
            about: { orderId: w.orderId, stopId: w.stopId, again: "yes" },
          });
        });
      }
    }
    return done;
  };
