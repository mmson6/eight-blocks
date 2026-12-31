import type { ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { BACK_AT_MINUTES } from "../../regular/rhythm";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { Cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import { addressOf } from "../menu";
import { oneByOne } from "../one-by-one";
import { happened } from "../orders/changed";
import { may } from "../orders/may";
import { type Member, orderAt } from "../orders/shop";
import type { Tx } from "../tx";
import { LONGEST_PAUSE_DAYS } from "./longest-pause";

// What a shop does besides its orders: take a break, add its own bags to a roast, let the mail collect, note a problem
// from its own counter, and try everything once with a test order (Web 7.4, 7.16, 7.19, 7.22, 14.4, 14.6).

export interface WorkDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
const asMember = (m: Member): Who => ({ kind: "user", userId: m.userId });

/** A pause without a last day: after so many days we ask once whether it is meant. */
export const REMIND_PAUSED_AFTER_DAYS = 3;

export interface PauseWish {
  /** The first day on which orders are on again. null: until they turn it on. */
  readonly until: PlainDate | "tomorrow" | null;
  /** What customers read. */
  readonly note: string | null;
}

/** "Pause new orders" (Web 7.16). What is paid goes on. On a break already it is another end, or another line for the customers. */
export const makePauseShop =
  ({ unit, clock }: WorkDeps) =>
  (m: Member, wish: PauseWish): Promise<void> =>
    unit.run(asMember(m), async (tx) => {
      const now = clock.now();
      const shop = await tx.shops.get(m.shopId);
      if (shop.status !== "active" && shop.status !== "paused")
        throw new Refused("changed_meanwhile", { status: shop.status });
      const today = localTime(now, shop.timeZone).day;
      const until = wish.until === "tomorrow" ? addDays(today, 1) : wish.until;
      if (until !== null && (until <= today || until > addDays(today, LONGEST_PAUSE_DAYS))) {
        throw new Refused("invalid_request", { field: "until" });
      }
      const note = wish.note?.trim() || null;
      if (note && note.length > 200) throw new Refused("invalid_request", { field: "note" });
      const what = await tx.shops.pause(m.shopId, { at: now, until, note });
      if (what === "never") throw new Refused("too_late", { why: "left" });
      // Another line for the customers is no news for the owners.
      if (what === "same_day") return;
      await tx.outbox.add({
        kind: "email",
        email: "orders_paused",
        about: {
          roasteryId: m.shopId,
          at: now.toISOString(),
          ...(what === "another_day" ? { changed: "yes" } : {}),
        },
      });
    });

/** Orders are on again. Who asked to be told hears it. */
export const makeResumeShop =
  ({ unit, clock }: WorkDeps) =>
  (m: Member): Promise<void> =>
    unit.run(asMember(m), async (tx) => {
      await tx.shops.get(m.shopId);
      if ((await resume(tx, m.shopId, clock.now())) === "never")
        throw new Refused("too_late", { why: "left" });
    });

async function resume(tx: Tx, shopId: string, now: Date): Promise<"now" | "already" | "never"> {
  const done = await tx.shops.resume(shopId);
  if (done !== "now") return done;
  for (const wait of await tx.asks.whoWaitsFor({ about: "roastery_back", roasteryId: shopId })) {
    await tx.outbox.add({
      kind: "email",
      email: "roaster_is_back",
      about: { waitId: wait.id, roasteryId: shopId, at: now.toISOString() },
    });
  }
  return done;
}

/** Every ten minutes: pauses whose day has come, and owners who may have forgotten one. */
export const makePauses =
  ({ unit, clock }: WorkDeps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const paused = await unit.run(SYSTEM, (tx) => tx.shops.paused());
    return oneByOne(paused, async (p) => {
      const { day, minutes } = localTime(now, p.timeZone);
      const over = p.until !== null && (p.until < day || (p.until === day && minutes >= BACK_AT_MINUTES));
      const remind =
        p.until === null &&
        p.remindedAt === null &&
        now.getTime() - (p.changedAt ?? p.at).getTime() >= REMIND_PAUSED_AFTER_DAYS * 86_400_000;
      if (!over && !remind) return 0;
      return unit.run(SYSTEM, async (tx) => {
        const shop = await tx.shops.get(p.id);
        if (shop.status !== "paused") return 0;
        if (over) {
          if ((await resume(tx, p.id, now)) === "now") await happened(tx, p.id, "orders_on_again");
          return 1;
        }
        await tx.shops.reminded(p.id, now);
        await tx.outbox.add({
          kind: "email",
          email: "orders_paused",
          about: { roasteryId: p.id, at: p.at.toISOString(), again: "yes" },
        });
        return 1;
      });
    });
  };

export type ExtraPlace = "website" | "wholesale" | "shelf";
const MOST_EXTRA_GRAMS = 500_000;

/** "Change how much you roast": their own bags in the same roast (Web 7.4). */
export const makeSetExtra =
  ({ unit, clock }: WorkDeps) =>
  (
    m: Member,
    roastId: string,
    productId: string,
    grams: Readonly<Partial<Record<ExtraPlace, number>>>,
  ): Promise<void> =>
    unit.run(asMember(m), async (tx) => {
      const roast = await tx.roasts.get(roastId);
      if (roast.roasteryId !== m.shopId) throw new NotFound("roast");
      if (roast.status === "roasted" || roast.status === "cancelled") throw new Refused("changed_meanwhile");
      const [coffee] = (await tx.shopping.menuOf(m.shopId)).filter((c) => c.id === productId);
      if (!coffee) throw new NotFound("coffee");
      for (const [place, amount] of Object.entries(grams) as [ExtraPlace, number][]) {
        if (!Number.isInteger(amount) || amount < 0 || amount > MOST_EXTRA_GRAMS) {
          throw new Refused("invalid_request", { field: place });
        }
        await tx.roasts.setExtra({ roastId, productId, place, grams: amount, by: m.userId, at: clock.now() });
      }
    });

/** "Ask USPS to collect them" (Web 7.12, 7.19). Free, with the mail of the next day on which it comes. */
export function makeAskToCollect({
  unit,
  clock,
  labels,
}: WorkDeps & { readonly labels: Pick<ShippingLabels, "askToCollect"> }) {
  return async (m: Member): Promise<{ readonly on: PlainDate; readonly boxes: number }> => {
    const ask = await unit.run(asMember(m), async (tx) => {
      const now = clock.now();
      const [shop] = await tx.shopping.shops([m.shopId]);
      if (!shop) throw new NotFound("roastery");
      const today = localTime(now, shop.timeZone).day;
      const boxes = await tx.boxes.printedAt(m.shopId);
      if (boxes.length === 0) throw new Refused("too_late", { why: "no_boxes" });
      const holidays = await tx.shopping.mailHolidays(today);
      let on = addDays(today, 1);
      while (new Date(`${on}T00:00:00Z`).getUTCDay() === 0 || holidays.includes(on)) on = addDays(on, 1);
      const row = await tx.boxes.collect({
        roasteryId: m.shopId,
        on,
        boxes: boxes.length,
        by: m.userId,
        at: now,
      });
      return { ...row, on, shop, refs: boxes.map((b) => b.labelRef) };
    });
    if (!ask.confirmation) {
      const { confirmation } = await labels.askToCollect({
        key: ask.id,
        from: addressOf(ask.shop),
        phone: ask.shop.phone,
        on: ask.on,
        refs: ask.refs,
      });
      await unit.run(SYSTEM, (tx) => tx.boxes.collectConfirmed(ask.id, confirmation));
    }
    return { on: ask.on, boxes: ask.refs.length };
  };
}

export interface OwnProblem {
  readonly place: "counter" | "website" | "wholesale";
  readonly on: PlainDate;
  readonly kind: "wrong_grind" | "wrong_coffee" | "torn_bag" | "burnt_or_stale" | "late" | "other";
  readonly productId: string | null;
  readonly roastedOn: PlainDate | null;
  readonly solvedWith: "new_bag" | "money_back" | "sorry";
  readonly cost: Cents;
  readonly note: string | null;
}
/** Something went wrong at their own counter, on their website or at a café (Web 14.6). */
export const makeAddOwnProblem =
  ({ unit, clock }: WorkDeps) =>
  (m: Member, problem: OwnProblem): Promise<{ readonly id: string }> =>
    unit.run(asMember(m), async (tx) => {
      const now = clock.now();
      const shop = await tx.shops.get(m.shopId);
      const today = localTime(now, shop.timeZone).day;
      if (problem.on > today || problem.on < addDays(today, -366))
        throw new Refused("invalid_request", { field: "on" });
      if (problem.productId) {
        const known = (await tx.shopping.menuOf(m.shopId)).some((c) => c.id === problem.productId);
        if (!known) throw new NotFound("coffee");
      }
      return tx.problems.addOwn(m.shopId, m.userId, problem, now);
    });

export type StopStep = "shelf" | "cafes" | "own_website" | "counter_sign" | "written_down";
/** What is still to do after a stopped batch (Web 14.4). */
export const makeTickStopStep =
  ({ unit, clock }: WorkDeps) =>
  (
    m: Member,
    stopId: string,
    step: StopStep,
    o: { readonly done: boolean; readonly note: string | null },
  ): Promise<void> =>
    unit.run(asMember(m), async (tx) => {
      const stop = await tx.stops.get(stopId);
      if (stop.shopId !== m.shopId) throw new NotFound("stop");
      await tx.stops.tick(stop, step, {
        done: o.done,
        note: o.note?.trim() || null,
        by: m.userId,
        at: clock.now(),
      });
    });

/** One order that looks like a real one, so the owner sees both sides before a stranger does (Web 7.22). */
export const makePlaceTestOrder =
  ({ unit, clock }: WorkDeps) =>
  (m: Member): Promise<{ readonly number: string }> =>
    unit.run(asMember(m), async (tx) => {
      const now = clock.now();
      const before = await tx.tests.openAt(m.shopId);
      if (before) return { number: before };
      const menu = await tx.shopping.menuOf(m.shopId);
      const coffee =
        menu.find((c) => c.kind === "coffee" && c.status === "published" && c.roasts.length > 0) ??
        menu.find((c) => c.kind === "coffee" && c.roasts.length > 0) ??
        menu.find((c) => c.kind === "coffee");
      const size = coffee?.sizes[0];
      if (!coffee || !size) throw new Refused("invalid_request", { why: "no_coffee" });
      const number = await tx.tests.place({
        by: m.userId,
        coffee,
        size,
        roast: coffee.roasts[0] ?? null,
        at: now,
      });
      await tx.outbox.add({
        kind: "email",
        email: "receipt",
        about: { checkoutId: number.checkoutId, round: "1" },
      });
      await tx.outbox.add({ kind: "email", email: "shop_new_order", about: { orderId: number.orderId } });
      return { number: number.number };
    });

/** "All roasted" for the test order alone, without waiting for the roast day. */
export const makeRoastTestOrder =
  ({ unit, clock }: WorkDeps) =>
  (m: Member, number: string): Promise<void> =>
    unit.run(asMember(m), async (tx) => {
      const now = clock.now();
      const order = await orderAt(tx, m, number);
      if (!order.isTest) throw new Refused("invalid_request", { why: "no_test_order" });
      if (order.status === "roasted") return;
      const to = may(order, "roast", "roastery", now);
      const today = localTime(now, order.shop.timeZone).day;
      for (const item of order.items) await tx.orders.changeItem(item.id, { roastedOn: today });
      await tx.orders.step(order, {
        to,
        event: "roasted",
        at: now,
        by: { kind: "roastery_member", userId: m.userId },
      });
      await tx.outbox.add({
        kind: "email",
        email: "just_roasted",
        about: { orderId: order.id, at: now.toISOString() },
      });
    });

export const makeRemoveTestOrder =
  ({ unit }: Pick<WorkDeps, "unit">) =>
  (m: Member, number: string): Promise<void> =>
    unit.run(asMember(m), async (tx) => {
      const order = await orderAt(tx, m, number);
      if (!order.isTest) throw new Refused("invalid_request", { why: "no_test_order" });
      await tx.tests.remove(order.checkoutId);
    });

/** Tomorrow it is gone by itself. */
export const makeTidyTestOrders =
  ({ unit, clock }: WorkDeps) =>
  (): Promise<number> =>
    unit.run(SYSTEM, (tx) => tx.tests.removeBefore(new Date(clock.now().getTime() - 86_400_000)));
