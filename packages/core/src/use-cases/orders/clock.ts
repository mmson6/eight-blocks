import { type Arrival, scannedBy, stillArrives } from "../../orders/arrival";
import { CHOICES, type ChoiceKind, type ChoiceOption, whenSilent } from "../../orders/choices";
import { windowsOn } from "../../orders/hold";
import { type OrderPlan, type Overdue, overdue } from "../../orders/overdue";
import { askIfRoastedAt } from "../../orders/roast-days";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { LATEST_CHARGE_MINUTES } from "../../regular/rhythm";
import type { Clock } from "../../shared/clock";
import { ANSWER_HOURS, TELL_SHOP_ON_DAY, TWICE_AFTER_DAYS } from "../../shared/limits";
import { localTime } from "../../shared/local-time";
import { daysBetween, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { MenuShop } from "../menu";
import { oneByOne } from "../one-by-one";
import { shelfPromise } from "../price-bag";
import { isOwnTest } from "../sample/shop";
import type { OrderRecord, Tx } from "../tx";
import { applyChoice, withoutTheStopped } from "./choose";
import { giftWaits } from "./gifts";
import { staysInTheShop } from "./held";
import { may } from "./may";
import { isWithTheBank } from "./money-back";
import { isComingBack, longerHold } from "./moving";
import { awaitedOn, isAsked, isAwaited, madeIn, roastedOnOf } from "./one-trip";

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
    // Regular orders belong on the shop's list. If the payment company is silent, this list waits for them, and no other one does.
    const waitsFrom = new Date(now.getTime() - LATEST_CHARGE_MINUTES * 60_000);
    const due = await unit.run(SYSTEM, (tx) => tx.roasts.toClose(now, waitsFrom));
    return oneByOne(due, (id) =>
      unit.run(SYSTEM, async (tx) => {
        const roast = await tx.roasts.get(id);
        if (roast.status !== "open" || roast.orderBy > now) return 0;
        const orders = await tx.orders.ofRoast(id, ["placed"]);
        let mine = 0;
        for (const order of orders) {
          if (order.changeUntil && order.changeUntil > now) continue;
          if (order.waitsForAddress) {
            await giftWaits(tx, order, now);
            continue;
          }
          if (madeIn(order, id).length > 0) mine += 1;
          // Bags of two roasts in one order: it closes with the later one.
          if (order.roastId !== id) continue;
          await tx.orders.step(order, {
            to: may(order, "close_roast", "clock", now),
            event: "scheduled",
            at: now,
            by: system,
          });
        }
        await tx.roasts.set(id, { status: "closed", roastedAt: null, roastedBy: null });
        const businesses = await tx.wholesale.orders({ roastId: id, statuses: ["placed"] });
        if (mine > 0 || businesses.length > 0)
          await tx.outbox.add({ kind: "email", email: "before_roast", about: { roastId: id } });
        return 1;
      }),
    );
  };

/** When it should stand on the shelf, or have left with the mail: what the customer's page promised. */
export function promiseOf(
  order: Pick<OrderRecord, "fulfillment" | "pickupFrom" | "placedAt" | "leavesOn" | "boxesLeaveAt">,
  shop: MenuShop,
  now: Date,
): Date | null {
  if (order.fulfillment === "pickup")
    return order.pickupFrom ?? (order.placedAt && shelfPromise(shop, order.placedAt));
  const zone = shop.timeZone;
  return scannedBy(order.leavesOn ?? localTime(order.boxesLeaveAt ?? order.placedAt ?? now, zone).day, zone);
}

/** The days on which a box comes, as far as they may still be said. */
export const boxArrives = (order: OrderRecord, now: Date): Arrival | null =>
  stillArrives({ ...order, roastedOn: roastedOnOf(order.items) }, order.shop.timeZone, now);

export function planOf(order: OrderRecord, now: Date): OrderPlan | null {
  // The mail brought it back, and its customer says first where it goes now. Until then the shop has nothing to do, and nobody is late.
  if (order.cameBack && order.fulfillment === "shipping") return null;
  const promisedAt = promiseOf(order, order.shop, now);
  if (!promisedAt) return null;
  // Nobody makes anything for it before the customer has said what they want instead.
  const open = order.items.filter(isAwaited);
  if (open.length > 0 && open.every(isAsked)) return null;
  const on = awaitedOn(order);
  return {
    status: order.status,
    askIfRoastedAt:
      on && order.changeUntil
        ? (order.askAgainAt ?? askIfRoastedAt(on, order.shop.timeZone, order.shop.roastsLate))
        : null,
    promisedAt,
    isSecondPromise: order.newTime,
  };
}
/**
 * Every page asks this, so that none says "Roasts Tuesday" on Thursday. In the evening of the roast day only the shop is asked: "Roasts today" is still
 * true then, and the customer hears nothing yet. With bags from two roasts the day of the later one stands there, so the earlier one is a matter
 * between the shop and us.
 */
export function latenessOf(order: OrderRecord, now: Date): Overdue {
  const plan = isOwnTest(order) ? null : planOf(order, now);
  if (!plan) return "on_time";
  const state = overdue(plan, order.shop.market.shopAnswerHours, now);
  return state === "ask_shop" && order.roastOn && order.roastOn >= localTime(now, order.shop.timeZone).day
    ? "on_time"
    : state;
}

/** Did the shop press its buttons? First we ask the shop, then the customer decides. */
export const makeAskWhoForgot =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const open = await unit.run(SYSTEM, (tx) => tx.orders.waiting(now));
    return oneByOne(open, (id) =>
      unit.run(SYSTEM, async (tx) => {
        const order = await tx.orders.get({ id });
        const plan = planOf(order, now);
        if (!plan || order.isTest) return 0;
        const hours = order.shop.market.shopAnswerHours;
        const state = overdue(plan, hours, now);
        if (state === "on_time") return 0;
        // Its roast was stopped, so nobody can call it ready. The customer has another question about it.
        if (await staysInTheShop(tx, order)) return 0;
        const day =
          (state === "ask_shop" ? awaitedOn(order) : order.roastOn) ??
          localTime(order.placedAt ?? now, order.shop.timeZone).day;
        if (state === "ask_shop" || state === "late") {
          // One question for each roast and round, however many orders wait for it.
          // "Later tonight" is a new question.
          const again =
            state === "ask_shop" && order.askAgainAt ? { again: order.askAgainAt.toISOString() } : {};
          const round = `${state}:${order.fulfillment}${again.again ? `:${again.again}` : ""}`;
          if (!(await tx.once(`ask:${order.shop.id}:${day}:${round}`))) return 0;
          await tx.orders.note(order.id, "shop_asked", now, system, state);
          await tx.outbox.add({
            kind: "email",
            email: "did_you_roast",
            about: { shopId: order.shop.id, orderId: order.id, on: day, round: state, ...again },
          });
          return 1;
        }
        // Nothing can be offered while their bank decides about the money.
        if ((await tx.choices.openOf(order.id)) || (await isWithTheBank(tx, order))) return 0;
        const before = await tx.choices.last(order.id);
        const again = before?.kind === "not_ready" && before.answeredAt !== null;
        if (again && now.getTime() - (before.answeredAt?.getTime() ?? 0) < TWICE_AFTER_DAYS * 86_400_000)
          return 0;
        await askCustomer(tx, order, "not_ready", now);
        await tx.outbox.add({
          kind: "email",
          email: "not_ready",
          about: { orderId: order.id, at: now.toISOString() },
        });
        return 1;
      }),
    );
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
  const options = o.options ?? CHOICES[kind].options;
  await tx.choices.open(order, {
    kind,
    options,
    withoutAnswer: whenSilent(kind, { asked, options }),
    answerBy: o.answerBy ?? new Date(now.getTime() + ANSWER_HOURS * 3_600_000),
    offers: o.offers ?? {},
    at: now,
  });
}

/**
 * Nobody came in time. The shop is paid, and the bag waits one more week. While something is open about it, nobody is late. If that was
 * answered when the last day was over, or on it, the bag waits for some more days.
 */
export const makeEndHolds =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const ids = await unit.run(SYSTEM, (tx) => tx.orders.heldUntilBefore(now));
    return oneByOne(ids, (id) =>
      unit.run(SYSTEM, async (tx) => {
        const order = await tx.orders.get({ id });
        if (order.status !== "ready" || !order.holdUntil || !holdIsOver(order.shop, order.holdUntil, now))
          return 0;
        const word = await tx.orders.lastWord(order.id);
        if (word === "open") return 0;
        if (word && localTime(word, order.shop.timeZone).day >= order.holdUntil) {
          await longerHold(tx, order, system, now);
          return 1;
        }
        const left = await withoutTheStopped(tx, order, now);
        await tx.orders.step(left, {
          to: may(left, "expire_hold", "clock", now),
          event: "expired",
          at: now,
          by: system,
        });
        if (!order.isTest) await tx.orders.release(order.id, now);
        await tx.outbox.add({ kind: "email", email: "nobody_came", about: { orderId: order.id } });
        return 1;
      }),
    );
  };

/** After closing time on the last day. */
export function holdIsOver(shop: MenuShop, until: PlainDate, now: Date): boolean {
  const { day, minutes } = localTime(now, shop.timeZone);
  if (day !== until) return day > until;
  return minutes >= (windowsOn(shop, day).at(-1)?.closes ?? 0);
}

/** Nobody answered: what silence means was said in the question. */
export const makeCloseChoices =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const due = await unit.run(SYSTEM, (tx) => tx.choices.due(now));
    return oneByOne(due, ({ orderId }) =>
      unit.run(SYSTEM, async (tx) => {
        const order = await tx.orders.get({ id: orderId });
        const open = await tx.choices.openOf(orderId);
        if (!open || open.answerBy > now) return 0;
        if (open.kind === "returned" && isComingBack(order)) {
          // The two days begin when the box is at the shop (`goOnAfterReturn`).
          const answerBy = new Date(now.getTime() + 86_400_000);
          await tx.choices.change(open.id, { options: open.options, offers: open.offers, answerBy });
          return 0;
        }
        // It has given up its counter since we asked, so nothing can wait there.
        const isShut = open.kind === "returned" && !order.shop.pickup;
        const silence = isShut ? "refund" : open.withoutAnswer;
        // Their bank decides about the money first, and the question waits for it.
        if ((silence === "refund" || silence === "new_bag") && (await isWithTheBank(tx, order))) return 0;
        try {
          await applyChoice(tx, order, open, silence, { by: system, now, address: null });
        } catch (error) {
          // Picked up meanwhile, or the like: the question has no meaning anymore.
          if (!(error instanceof Refused)) throw error;
          await tx.choices.close(orderId, "outdated", now);
        }
        return 1;
      }),
    );
  };

/** And the customer once more on this one. */
export const REMIND_ON_DAY = 5;

/** At 8:00 am: the shop on day 3 of the hold, the customer on day 5 and on the last day. */
export const makeRemindPickups =
  ({ unit, clock }: ClockDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const ready = (await unit.run(SYSTEM, (tx) => tx.orders.onTheShelf())).flatMap((o) => {
      const { day, minutes } = localTime(now, o.timeZone);
      return minutes >= 8 * 60 && minutes < 20 * 60
        ? [{ ...o, day, waits: daysBetween(o.readyOn, day) }]
        : [];
    });
    // One email for all of them, however many wait since the same day.
    const third = ready.filter((o) => o.waits === TELL_SHOP_ON_DAY && o.day < o.holdUntil);
    const shops = [...new Map(third.map((o) => [o.shopId, o])).values()];
    const told = await oneByOne(shops, (o) =>
      unit.run(SYSTEM, async (tx) => {
        if (!(await tx.once(`pickups_wait:${o.shopId}:${o.day}`))) return 0;
        await tx.outbox.add({
          kind: "email",
          email: "pickups_wait",
          about: { roasteryId: o.shopId, since: o.readyOn },
        });
        return 1;
      }),
    );
    const reminded = await oneByOne(ready, async (o) => {
      const last = o.holdUntil === o.day;
      if (!last && o.waits !== REMIND_ON_DAY) return 0;
      return unit.run(SYSTEM, async (tx) => {
        if (!(await tx.once(`hold:${o.id}:${o.day}`))) return 0;
        await tx.outbox.add({
          kind: "email",
          email: last ? "last_day" : "still_waiting",
          about: { orderId: o.id },
        });
        return 1;
      });
    });
    return told + reminded;
  };
