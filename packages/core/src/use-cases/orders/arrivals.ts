import {
  type ArrivalEnd,
  type ArrivalKind,
  type ArrivalNow,
  HERE,
  type HereState,
  hereState,
  isAtTheCounter,
} from "../../orders/here";
import { holdUntil, windowsOn } from "../../orders/hold";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import { type MenuShop, openDaysOf } from "../menu";
import { oneByOne } from "../one-by-one";
import { opensNext } from "../price-bag";
import type { OrderRecord, Tx } from "../tx";
import { withoutTheMissing, withoutTheStopped } from "./choose";
import { byCustomer } from "./customer";
import { mayLeaveTheShop, staysInTheShop } from "./held";
import { may } from "./may";
import type { Member } from "./shop";

// Somebody stands at the counter, or at a closed door (App C.2 to C.13, roasters 2.2, 2.14, 3.4). The phone never says more than is true,
// one person rings once for all their bags, and the first tap in the shop ends the ring on every screen there.

export interface ArrivalRecord extends ArrivalNow {
  readonly id: string;
  readonly shopId: string;
  readonly person: string;
  readonly orderIds: readonly string[];
}

/** Who can hear a ring at this moment. */
export interface Screens {
  /** At the counter, or the only one of the shop, and we have heard from it within a minute. */
  readonly tablets: number;
  /** Phones of the team that show our notices about this. */
  readonly phones: number;
  /** The page Today in a browser that may make a sound. */
  readonly browsers: number;
}
export const canHear = (s: Screens): boolean => s.tablets + s.phones + s.browsers > 0;

export interface Arrivals {
  /** The one that is not over, of this person at this shop. Locks it. */
  openOf(shopId: string, person: string): Promise<ArrivalRecord | null>;
  /** The one that is not over, in which this order is: of the customer, or of the friend who picks it up. Locks it. */
  openWith(orderId: string): Promise<ArrivalRecord | null>;
  /** Locks it. */
  get(id: string): Promise<ArrivalRecord>;
  /** The last one in which this order was, also when it is over. */
  lastOf(orderId: string): Promise<ArrivalRecord | null>;
  begin(o: {
    readonly shopId: string;
    readonly person: string;
    readonly kind: ArrivalKind;
    readonly orderIds: readonly string[];
    readonly at: Date;
  }): Promise<ArrivalRecord>;
  /** It rings once more, for all of these orders. */
  again(
    id: string,
    o: { readonly kind: ArrivalKind; readonly orderIds: readonly string[]; readonly at: Date },
  ): Promise<void>;
  seen(id: string, o: { readonly by: string; readonly at: Date; readonly opensAt?: Date }): Promise<void>;
  end(id: string, how: ArrivalEnd, at: Date): Promise<void>;
  /** Everybody who waits in this shop now, whoever came first. Locks them. */
  openAt(shopId: string): Promise<readonly ArrivalRecord[]>;
  /** What else this person can take along at this counter: the numbers of all bags that wait there, with this one. */
  bagsOf(order: OrderRecord): Promise<readonly { readonly id: string; readonly number: string }[]>;
  /** How often it rang for this order since then. */
  ringsSince(orderId: string, since: Date): Promise<number>;
  screens(shopId: string, now: Date): Promise<Screens>;
  /** Only numbers stay: how often it rang, and how fast somebody answered. */
  count(shopId: string, day: PlainDate, what: "ring" | { readonly seconds: number }): Promise<void>;
  /** One more without an answer. Returns how many it are in a row. */
  silence(shopId: string, day: PlainDate): Promise<number>;
  /** They rang so long ago, and nothing has happened since. */
  olderThan(at: Date): Promise<readonly { readonly id: string }[]>;
  /** What was said yesterday is gone today. */
  forget(before: Date): Promise<number>;
}

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

/** Whoever has an account is one person on every phone. A guest is known by the email of the payment. */
export const personOf = (o: Pick<OrderRecord, "person" | "checkoutId">): string =>
  o.person.userId ?? o.person.email?.toLowerCase() ?? o.checkoutId;

export interface HereNow {
  readonly state: HereState;
  /** When it rang, when somebody saw it, or when it ended. */
  readonly at: Date | null;
  /** The door opens at this moment: the shop has said so, or its hours do. */
  readonly opensAt: Date | null;
  /** It rings in this shop. Otherwise the button only shows the name. */
  readonly rings: boolean;
  /** The shop is open right now. */
  readonly isOpen: boolean;
  /** So often it can still ring in this hour. */
  readonly left: number;
  /** The other bags of this person on the same shelf. They ring together. */
  readonly together: readonly string[];
}

export const isOpenNow = (shop: MenuShop, now: Date): boolean => {
  const { day, minutes } = localTime(now, shop.timeZone);
  return windowsOn(shop, day).some((w) => minutes >= w.opens && minutes < w.closes);
};
const HOUR = 3_600_000;

export async function hereNow(tx: Tx, order: OrderRecord, now: Date): Promise<HereNow> {
  const { shop } = order;
  const last = await tx.arrivals.lastOf(order.id);
  const isOpen = isOpenNow(shop, now);
  const heard = shop.ringsHere && canHear(await tx.arrivals.screens(shop.id, now));
  const told = hereState(last, heard, now);
  // Who has the coffee stands in the order. A tap on the wrong name is taken back there, and then nobody has it.
  const isTheirs = order.status === "fulfilled" && !order.neverLeft;
  const state = isTheirs ? "done" : told === "done" || order.neverLeft ? "quiet" : told;
  const used = await tx.arrivals.ringsSince(order.id, new Date(now.getTime() - HOUR));
  return {
    state,
    at: last && state !== "quiet" ? (last.endedAt ?? last.seenAt ?? last.rangAt) : null,
    opensAt: last?.opensAt && state === "opens_soon" ? last.opensAt : isOpen ? null : opensNext(shop, now),
    rings: shop.ringsHere,
    isOpen,
    left: Math.max(0, HERE.ringsInAnHour - used),
    together: (await bagsHere(tx, order, now)).filter((b) => b.id !== order.id).map((b) => b.number),
  };
}

/**
 * What this person can take along at this counter, with this bag. One of a stopped roast stays in the shop, and one that nobody could find is not
 * there: neither of them rings, and nobody has it when they say "I have my coffee".
 */
async function bagsHere(
  tx: Tx,
  order: OrderRecord,
  now: Date,
): Promise<readonly { readonly id: string; readonly number: string }[]> {
  const there: { readonly id: string; readonly number: string }[] = [];
  for (const bag of await tx.arrivals.bagsOf(order)) {
    if (bag.id !== order.id) {
      const other = await tx.orders.get({ id: bag.id });
      if (!isAtTheCounter(other, now) || (await staysInTheShop(tx, other))) continue;
    }
    there.push(bag);
  }
  return there;
}

/** What the page at the counter shows. Asked every few seconds while it is open. */
export const makeLookAtHere =
  ({ unit, clock }: Deps) =>
  (number: string): Promise<HereNow> =>
    unit.look(SYSTEM, async (tx) => hereNow(tx, await tx.orders.get({ number }), clock.now()));

/**
 * "I am here", or "I am still here, and nobody finds it". Outside of the hours nothing rings: the answer says when the door opens. It does the
 * same for whoever has the link of the customer or that of a friend, so the caller has asked before who this is.
 */
export const makeSayHere =
  ({ unit, clock }: Deps) =>
  (number: string, kind: HereSays): Promise<HereNow> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      if (kind === "not_yet") {
        await notYet(tx, order, now);
        return hereNow(tx, order, now);
      }
      if (!isAtTheCounter(order, now)) throw new Refused("too_late", { status: order.status });
      await mayLeaveTheShop(tx, order);
      if (order.shop.ringsHere && isOpenNow(order.shop, now)) await ring(tx, order, kind, now);
      return hereNow(tx, order, now);
    });

/** not_yet: they pressed it on their way there. */
export type HereSays = "counter" | "not_found" | "not_yet";
/** Nobody has to look for them anymore. It counts as a ring all the same, and at a closed door there is nothing to take back. */
export async function notYet(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
  const open = await tx.arrivals.openWith(order.id);
  if (open && open.kind !== "door") await tx.arrivals.end(open.id, "over", now);
}

/** It rings in the shop, once for all bags of this person. False: it has rung enough, or a moment ago. */
export async function ring(
  tx: Tx,
  order: OrderRecord,
  kind: ArrivalKind,
  now: Date,
  /** A friend picks up this one bag, and may stand there at the same time as the customer. */
  isFriend = false,
): Promise<boolean> {
  const { shop } = order;
  const person = isFriend ? `friend:${order.id}` : personOf(order);
  const open = await tx.arrivals.openOf(shop.id, person);
  const isNew = open === null || now.getTime() - open.rangAt.getTime() > HERE.overAfter;
  // The same press twice, or somebody is on their way to them already.
  if (open && !isNew && open.kind === kind) {
    const isWaiting = open.seenAt !== null && now.getTime() - open.seenAt.getTime() <= HERE.sayNameAfter;
    if (isWaiting || now.getTime() - open.rangAt.getTime() < HERE.againAfter) return false;
  }
  const used = await tx.arrivals.ringsSince(order.id, new Date(now.getTime() - HOUR));
  if (used >= HERE.ringsInAnHour) return false;
  const bags = isFriend ? [] : (await bagsHere(tx, order, now)).map((b) => b.id);
  const orderIds = bags.includes(order.id) ? bags : [order.id, ...bags];
  if (open && isNew) await tx.arrivals.end(open.id, "over", now);
  const mine =
    open && !isNew ? open : await tx.arrivals.begin({ shopId: shop.id, person, kind, orderIds, at: now });
  if (mine === open) await tx.arrivals.again(open.id, { kind, orderIds, at: now });
  const today = localTime(now, shop.timeZone).day;
  await tx.arrivals.count(shop.id, today, "ring");
  await tellTheShop(tx, mine.id, kind, shop.id, now);
  return true;
}

/**
 * A tablet hears it by itself, because it asks every ten seconds. The phones of the team are quiet for a minute where one is, and ring at
 * once where none is. In a shop without a tablet they ring once more after half a minute. At a closed door nobody stands beside the tablet, so
 * the phones ring at once.
 */
async function tellTheShop(
  tx: Tx,
  arrivalId: string,
  kind: ArrivalKind,
  shopId: string,
  now: Date,
): Promise<void> {
  const { tablets } = await tx.arrivals.screens(shopId, now);
  const alone = tablets === 0 ? { alone: "yes" } : {};
  const message = (round: "1" | "2") =>
    ({
      kind: "email",
      email: "somebody_is_here",
      about: { arrivalId, rang: now.toISOString(), round, ...alone },
    }) as const;
  if (tablets > 0 && kind !== "door")
    return tx.outbox.add(message("2"), new Date(now.getTime() + HERE.tabletAlone));
  await tx.outbox.add(message("1"));
  await tx.outbox.add(message("2"), new Date(now.getTime() + HERE.phonesAgain));
}

/** Whatever a shop can say to somebody who stands there. */
export type HereAnswer = "one_minute" | "not_here" | "here_it_is" | "opens_soon";

export const makeAnswerHere =
  ({ unit, clock }: Deps) =>
  (m: Member, id: string, answer: HereAnswer): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const a = await tx.arrivals.get(id);
      if (a.shopId !== m.shopId) throw new NotFound("arrival");
      // Somebody else was faster, or they have their coffee. That is what everybody wanted.
      if (a.endedAt !== null) return;
      await answered(tx, a, now, m.userId);
      if (answer === "not_here") {
        await tx.arrivals.end(id, "not_here", now);
        const [orderId] = a.orderIds;
        if (orderId)
          await tx.outbox.add({
            kind: "email",
            email: "not_here_yet",
            about: { orderId, at: now.toISOString() },
          });
        return;
      }
      if (answer !== "opens_soon") return tx.arrivals.seen(id, { by: m.userId, at: now });
      // Everybody at that door hears it, and not only whoever pressed last.
      const opensAt = new Date(now.getTime() + HERE.opensIn);
      const waiting = (await tx.arrivals.openAt(m.shopId)).filter((w) => w.kind === "door");
      for (const one of waiting.some((w) => w.id === id) ? waiting : [a, ...waiting]) {
        if (one.id !== id) await answered(tx, one, now, m.userId);
        await tx.arrivals.seen(one.id, { by: m.userId, at: now, opensAt });
        const [orderId] = one.orderIds;
        if (orderId)
          await tx.outbox.add({
            kind: "email",
            email: "opens_soon",
            about: { orderId, at: now.toISOString(), opensAt: opensAt.toISOString() },
          });
      }
    });

/** The first tap counts, and only once. */
async function answered(tx: Tx, a: ArrivalRecord, now: Date, by: string): Promise<void> {
  if (a.seenAt !== null) return;
  await tx.outbox.add({ kind: "note_over", about: { shopId: a.shopId, key: `here:${a.id}`, by } });
  const [first] = a.orderIds;
  const zone = first ? (await tx.orders.get({ id: first })).shop.timeZone : "UTC";
  const seconds = Math.max(0, Math.round((now.getTime() - a.rangAt.getTime()) / 1000));
  await tx.arrivals.count(a.shopId, localTime(now, zone).day, { seconds });
}

/** Their bag was handed over. When it was the last one of them, nobody waits there anymore. */
export async function nobodyWaitsFor(tx: Tx, order: OrderRecord, now: Date, by: string): Promise<void> {
  const a = await tx.arrivals.openWith(order.id);
  if (!a) return;
  await answered(tx, a, now, by);
  const left = (await bagsHere(tx, order, now)).filter((b) => b.id !== order.id && a.orderIds.includes(b.id));
  if (left.length === 0) await tx.arrivals.end(a.id, "done", now);
  else if (a.seenAt === null) await tx.arrivals.seen(a.id, { by, at: now });
}

/** "I have my coffee" (App C.6). It ends the wait from the customer's side, and the money of the shop is free as after its own tap. */
export const makeSayGotIt =
  ({ unit, clock }: Deps) =>
  (who: Who, number: string): Promise<{ readonly numbers: readonly string[] }> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      if (order.status === "fulfilled") return { numbers: [] };
      await mayLeaveTheShop(tx, order);
      const a = await tx.arrivals.openWith(order.id);
      // All bags that rang together went over the counter together.
      const ids = a?.orderIds.includes(order.id) ? a.orderIds : [order.id];
      const numbers: string[] = [];
      for (const id of ids) {
        const whole = id === order.id ? order : await tx.orders.get({ id });
        // Its roast can have been stopped since it rang.
        if (whole.id !== order.id && (!isAtTheCounter(whole, now) || (await staysInTheShop(tx, whole))))
          continue;
        const one = await withoutTheStopped(tx, await withoutTheMissing(tx, whole, now), now);
        await tx.orders.step(one, {
          to: may(one, "say_got_it", "customer", now),
          event: "got_it",
          at: now,
          by: byCustomer(who),
          change: { fulfilledAt: now },
        });
        if (!one.isTest) await tx.orders.release(one.id, now);
        await tx.choices.close(one.id, "outdated", now);
        numbers.push(one.number);
      }
      await nobodyWaitsFor(tx, order, now, who.kind === "user" ? who.userId : "guest");
      return { numbers };
    });

/** Within ten minutes: it was a slip of the finger, and the bag is still there. */
export const makeUndoGotIt =
  ({ unit, clock }: Deps) =>
  (who: Who, number: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const order = await tx.orders.get({ number });
      if (order.status === "ready") return;
      const today = localTime(now, order.shop.timeZone).day;
      await tx.orders.step(order, {
        to: may(order, "undo_got_it", "customer", now),
        event: "undone",
        at: now,
        by: byCustomer(who),
        change: {
          fulfilledAt: null,
          holdUntil: order.holdUntil ?? holdUntil(today, order.shop.market.holdDays, openDaysOf(order.shop)),
        },
      });
      await tx.orders.takeBackRelease(order.id);
    });

/** Every minute: a ring that nobody has answered is over after twenty, and after three in a row the owner hears of it. */
export const makeEndArrivals =
  ({ unit, clock }: Deps) =>
  async (): Promise<number> => {
    const now = clock.now();
    const old = await unit.run(SYSTEM, (tx) =>
      tx.arrivals.olderThan(new Date(now.getTime() - HERE.overAfter)),
    );
    return oneByOne(old, ({ id }) =>
      unit.run(SYSTEM, async (tx) => {
        const a = await tx.arrivals.get(id);
        if (a.endedAt !== null || now.getTime() - a.rangAt.getTime() < HERE.overAfter) return 0;
        await tx.arrivals.end(id, "over", now);
        const [first] = a.orderIds;
        if (a.seenAt !== null || !first) return 1;
        const { shop } = await tx.orders.get({ id: first });
        const today = localTime(now, shop.timeZone).day;
        const inARow = await tx.arrivals.silence(shop.id, today);
        if (inARow === HERE.silentInARow && (await tx.once(`nobody_taps:${shop.id}:${today}`)))
          await tx.outbox.add({
            kind: "email",
            email: "nobody_taps",
            about: { roasteryId: shop.id, on: today },
          });
        return 1;
      }),
    );
  };
