import { CHOICES, type ChoiceKind, type ChoiceOption, whenSilent } from "../../orders/choices";
import { type OrderPlan, overdue } from "../../orders/overdue";
import { askIfRoastedAt } from "../../orders/roast-days";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { atLocal, localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { MenuShop } from "../menu";
import { opensNext } from "../price-bag";
import type { OrderRecord, Tx } from "../tx";
import { applyChoice } from "./choose";
import { giftWaits } from "./gifts";
import { may } from "./may";
import { isComingBack } from "./moving";

// What happens to orders without anybody pressing a button (docs/JOBS_AND_MESSAGES.md, part 2). Every job asks "is
// this still so?" in the transaction in which it changes something, so it can run late or twice.

export interface ClockDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
const system = { kind: "system" } as const;

/** The order-by time is over: orders wait for the roast now, and the shop hears what to roast. */
export const makeCloseRoasts =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const due = await unit.run(SYSTEM, (tx) => tx.roasts.toClose(now));
    for (const id of due) {
      await unit.run(SYSTEM, async (tx) => {
        const roast = await tx.roasts.get(id);
        if (roast.status !== "open" || roast.orderBy > now) return;
        const orders = await tx.orders.ofRoast(id, ["placed"]);
        let mine = 0;
        for (const order of orders) {
          // Bags of two roasts in one order: it closes with the later one.
          if (order.roastId !== id || (order.changeUntil && order.changeUntil > now)) continue;
          if (order.waitsForAddress) {
            await giftWaits(tx, order, now);
            continue;
          }
          await tx.orders.step(order, {
            to: may(order, "close_roast", "clock", now),
            event: "scheduled",
            at: now,
            by: system,
          });
          mine += 1;
        }
        await tx.roasts.set(id, { status: "closed", roastedAt: null, roastedBy: null });
        if (mine > 0) await tx.outbox.add({ kind: "email", email: "before_roast", about: { roastId: id } });
      });
    }
    return due.length;
  };

/** When it should stand on the shelf, or have left with the mail: what the customer's page promised. */
export function promiseOf(
  order: Pick<OrderRecord, "fulfillment" | "pickupFrom" | "placedAt" | "leavesOn" | "boxesLeaveAt">,
  shop: MenuShop,
  now: Date,
): Date | null {
  if (order.fulfillment === "pickup")
    return order.pickupFrom ?? (order.placedAt && shelfPromise(shop, order.placedAt));
  // A box should be scanned by the morning after the day it was to leave.
  const zone = shop.timeZone;
  const leavesOn = order.leavesOn ?? localTime(order.boxesLeaveAt ?? order.placedAt ?? now, zone).day;
  return atLocal(addDays(leavesOn, 1), 10 * 60, zone);
}

export function planOf(order: OrderRecord, now: Date): OrderPlan | null {
  const promisedAt = promiseOf(order, order.shop, now);
  if (!promisedAt) return null;
  // A bag that stood ready for pickup and goes in the mail after all waits like any other box.
  const waits = order.fulfillment === "shipping" && order.status === "ready";
  return {
    status: waits ? "roasted" : order.status,
    askIfRoastedAt:
      order.roastOn && order.changeUntil ? askIfRoastedAt(order.roastOn, order.shop.timeZone) : null,
    promisedAt,
  };
}
/** A bag from the shelf is set aside within the first open hour. */
export const shelfPromise = (shop: MenuShop, placedAt: Date): Date =>
  new Date(opensNext(shop, placedAt).getTime() + 60 * 60_000);

const TWICE_AFTER_DAYS = 4;

/** Did the shop press its buttons? First we ask the shop, then the customer decides. */
export const makeAskWhoForgot =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const open = await unit.run(SYSTEM, (tx) => tx.orders.waiting(now));
    let asked = 0;
    for (const id of open) {
      await unit.run(SYSTEM, async (tx) => {
        const order = await tx.orders.get({ id });
        const plan = planOf(order, now);
        if (!plan || order.isTest) return;
        const hours = order.shop.market.shopAnswerHours;
        const state = overdue(plan, hours, now);
        if (state === "on_time") return;
        const day = order.roastOn ?? localTime(order.placedAt ?? now, order.shop.timeZone).day;
        if (state === "ask_shop" || state === "late") {
          // One question for each roast and round, however many orders wait for it.
          if (!(await tx.once(`ask:${order.shop.id}:${day}:${state}:${order.fulfillment}`))) return;
          asked += 1;
          await tx.orders.note(order.id, "shop_asked", now, system, state);
          await tx.outbox.add({
            kind: "email",
            email: "did_you_roast",
            about: { shopId: order.shop.id, orderId: order.id, on: day, round: state },
          });
          return;
        }
        if (await tx.choices.openOf(order.id)) return;
        const before = await tx.choices.last(order.id);
        const again = before?.kind === "not_ready" && before.answeredAt !== null;
        if (again && now.getTime() - (before.answeredAt?.getTime() ?? 0) < TWICE_AFTER_DAYS * 86_400_000)
          return;
        await askCustomer(tx, order, "not_ready", now);
        asked += 1;
        await tx.outbox.add({
          kind: "email",
          email: "not_ready",
          about: { orderId: order.id, at: now.toISOString() },
        });
      });
    }
    return asked;
  };

export async function askCustomer(
  tx: Tx,
  order: OrderRecord,
  kind: ChoiceKind,
  now: Date,
  o: {
    readonly offers?: Readonly<Record<string, string>>;
    readonly options?: readonly ChoiceOption[];
    readonly answerBy?: Date;
  } = {},
): Promise<void> {
  const asked = await tx.choices.asked(order.id);
  await tx.choices.open(order, {
    kind,
    options: o.options ?? CHOICES[kind].options,
    withoutAnswer: whenSilent(kind, { asked }),
    answerBy: o.answerBy ?? new Date(now.getTime() + ANSWER_HOURS * 3_600_000),
    offers: o.offers ?? {},
    at: now,
  });
}

/** Two days are enough to read an email, and short enough that nobody waits for nothing. */
const ANSWER_HOURS = 48;

/** Nobody came in time. The shop is paid, and the bag waits one more week. */
export const makeEndHolds =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const ids = await unit.run(SYSTEM, (tx) => tx.orders.heldUntilBefore(now));
    let ended = 0;
    for (const id of ids) {
      await unit.run(SYSTEM, async (tx) => {
        const order = await tx.orders.get({ id });
        if (order.status !== "ready" || !order.holdUntil || !holdIsOver(order.shop, order.holdUntil, now))
          return;
        await tx.orders.step(order, {
          to: may(order, "expire_hold", "clock", now),
          event: "expired",
          at: now,
          by: system,
        });
        if (!order.isTest) await tx.orders.release(order.id, now);
        await tx.outbox.add({ kind: "email", email: "nobody_came", about: { orderId: order.id } });
        ended += 1;
      });
    }
    return ended;
  };

/** After closing time on the last day. */
export function holdIsOver(shop: MenuShop, until: PlainDate, now: Date): boolean {
  const { day, minutes } = localTime(now, shop.timeZone);
  if (day !== until) return day > until;
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const closes = Math.max(0, ...shop.hours.filter((h) => h.weekday === weekday).map((h) => h.closes));
  return minutes >= closes;
}

/** Nobody answered: what silence means was said in the question. */
export const makeCloseChoices =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const due = await unit.run(SYSTEM, (tx) => tx.choices.due(now));
    let closed = 0;
    for (const { orderId } of due) {
      await unit.run(SYSTEM, async (tx) => {
        const order = await tx.orders.get({ id: orderId });
        const open = await tx.choices.openOf(orderId);
        if (!open || open.answerBy > now) return;
        if (open.kind === "returned" && isComingBack(order)) {
          // The two days begin when the box is at the shop (`goOnAfterReturn`).
          const answerBy = new Date(now.getTime() + 86_400_000);
          await tx.choices.change(open.id, { options: open.options, offers: open.offers, answerBy });
          return;
        }
        try {
          await applyChoice(tx, order, open, open.withoutAnswer, { by: system, now, address: null });
        } catch (error) {
          // Picked up meanwhile, or the like: the question has no meaning any more.
          if (!(error instanceof Refused)) throw error;
          await tx.choices.close(orderId, "outdated", now);
        }
        closed += 1;
      });
    }
    return closed;
  };

/** Day 5 of the hold, and the last day, at 8:00 am. */
export const makeRemindPickups =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const ready = await unit.run(SYSTEM, (tx) => tx.orders.onTheShelf());
    let sent = 0;
    for (const o of ready) {
      const { day, minutes } = localTime(now, o.timeZone);
      if (minutes < 8 * 60 || minutes >= 20 * 60) continue;
      const last = o.holdUntil === day;
      const fifth = !last && addDays(o.readyOn, 5) === day;
      if (!last && !fifth) continue;
      await unit.run(SYSTEM, async (tx) => {
        if (!(await tx.once(`hold:${o.id}:${day}`))) return;
        sent += 1;
        await tx.outbox.add({
          kind: "email",
          email: last ? "last_day" : "still_waiting",
          about: { orderId: o.id },
        });
      });
    }
    return sent;
  };
