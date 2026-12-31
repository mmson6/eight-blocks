import { isAtTheCounter } from "../../orders/here";
import { firstLiveDay, LIVE, type LiveShows, liveFrom, liveLater, liveShows } from "../../orders/live";
import { UNDO_READY_MINUTES } from "../../orders/transitions";
import type { Secrets } from "../../ports/secrets";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { Platform } from "../account/phones";
import { isOwnTest } from "../sample/shop";
import type { OrderRecord, Tx } from "../tx";
import { hereNow, isOpenNow, ring } from "./arrivals";
import { isAllHeld, mayLeaveTheShop } from "./held";

// The order on the lock screen (App C.1). It comes by itself on the first and on the last day of a bag, on a day between when somebody says
// "I am coming today", and it leaves with the bag, with "Not today", and when the shop closes. All bags of one person at one shop are one card.

export interface LivePhone {
  readonly id: string;
  /** It paid without an account, and hears about that payment only. */
  readonly isGuest: boolean;
  readonly platform: Platform;
  readonly token: string;
  /** With it a card begins by itself on an iPhone. */
  readonly liveToken: string | null;
  /** false: somebody has switched it off for their lock screen (App 8.17). */
  readonly wants: boolean;
}
export type LiveEnd = "not_today" | "done" | "day_over" | "stopped" | "gone" | "unwanted";
export interface LiveCardRecord {
  readonly id: string;
  readonly orderId: string;
  /** null: only the card itself has an address. */
  readonly phone: LivePhone | null;
  readonly platform: Platform;
  readonly token: string | null;
  /** A print of what it says. null: it has not begun yet. */
  readonly said: string | null;
  readonly begunAt: Date;
  readonly endedHow: LiveEnd | null;
}

export interface LockScreens {
  /** The phones of this customer, and those that paid for it without an account. */
  phonesOf(order: OrderRecord): Promise<readonly LivePhone[]>;
  /** The cards of this order on this day, also those that have ended. */
  cardsOn(orderId: string, day: PlainDate): Promise<readonly LiveCardRecord[]>;
  /** null: another worker was faster. */
  begin(o: {
    readonly orderId: string;
    readonly day: PlainDate;
    readonly phone: Pick<LivePhone, "id" | "isGuest" | "platform">;
    readonly at: Date;
  }): Promise<LiveCardRecord | null>;
  /** The hand-over was a mistake, or somebody comes today after all. */
  reopen(orderId: string, day: PlainDate, at: Date): Promise<void>;
  /** An iPhone has told us the address of a card. */
  keepToken(o: {
    readonly orderId: string;
    readonly day: PlainDate;
    readonly phoneToken: string | null;
    readonly token: string;
    readonly at: Date;
  }): Promise<void>;
  said(
    id: string,
    o: { readonly said: string | null; readonly turns: Date | null; readonly at?: Date },
  ): Promise<void>;
  end(id: string, how: LiveEnd, at: Date): Promise<void>;
  /** On all phones of this customer, also on those where it has not begun yet. */
  notToday(order: OrderRecord, day: PlainDate, at: Date): Promise<void>;
  /** Somebody has switched it on or off. Our worker looks at all of their bags that wait. */
  lookAgain(userId: string, at: Date): Promise<void>;
  /** Bags of somebody that wait at a counter, or have a card of today. Of their account, and of what this phone paid without one. */
  numbersOf(o: {
    readonly userId: string | null;
    readonly checkoutIds: readonly string[];
    readonly now: Date;
  }): Promise<readonly string[]>;
  /** Cards that turn now, and orders whose card could begin. */
  due(now: Date): Promise<readonly string[]>;
  keepGuest(o: {
    readonly checkoutId: string;
    readonly platform: Platform;
    readonly token: string;
    readonly liveToken: string | null;
    readonly at: Date;
  }): Promise<void>;
}

/** What stands on the screen, before anybody puts it into words. */
export interface OnScreen {
  /** The first one of their orders there. The card carries its number. */
  readonly order: OrderRecord;
  readonly bags: number;
  readonly day: PlainDate;
  readonly shows: LiveShows;
  /** Signed. With it a phone can say "I am here" and "Not today" for this order on this day, and nothing else. */
  readonly key: string;
}
/** Where the card stands on a phone: one place for each order and day. */
export const livePlace = (number: string, day: PlainDate): string => `live:${number}:${day}`;
export interface LivePlan {
  readonly place: string;
  /** null: nothing of this order stands on a screen from now on. */
  readonly screen: OnScreen | null;
  readonly open: readonly LiveCardRecord[];
  /** What still stands on a screen and must not. */
  readonly leave: readonly { readonly card: LiveCardRecord; readonly how: LiveEnd }[];
  /** Phones on which it has to begin. */
  readonly begin: readonly LivePhone[];
}

type Standing =
  | { readonly is: "on"; readonly shows: LiveShows }
  /** It is not its day, or too early in the morning. */
  | { readonly is: "waits" }
  | { readonly is: "off"; readonly how: LiveEnd };
const off = (how: LiveEnd): Standing => ({ is: "off", how });

/** One of two coffees was stopped: that one stays in the shop, and they come for the other one. */
const bagsIn = (order: OrderRecord, held: readonly string[]): number =>
  order.items.reduce((n, i) => (held.includes(i.id) ? n : n + i.quantity), 0);
const isThere = (order: OrderRecord, now: Date): boolean =>
  order.status !== "expired" && isAtTheCounter(order, now);

async function standingOf(
  tx: Tx,
  order: OrderRecord,
  cards: readonly LiveCardRecord[],
  held: readonly string[],
  now: Date,
): Promise<Standing> {
  const { shop } = order;
  const { day } = localTime(now, shop.timeZone);
  if (cards.some((c) => c.endedHow === "not_today")) return off("not_today");
  if (!isThere(order, now)) {
    const at = order.pickupFrom;
    const needsLonger =
      cards.length > 0 &&
      order.fulfillment === "pickup" &&
      order.status === "roasted" &&
      at !== null &&
      at > now &&
      localTime(at, shop.timeZone).day === day;
    if (needsLonger) return { is: "on", shows: liveLater(shop, at) };
    return off(order.status === "fulfilled" && !order.neverLeft ? "done" : "stopped");
  }
  // Nobody hands it over, or somebody else picks it up.
  if (isAllHeld(order.items, held) || (await tx.friends.of(order.id)) !== null) return off("stopped");
  const shows = liveShows(shop, await hereNow(tx, order, now), now);
  if (shows.now.says === "closed") return off("day_over");
  if (cards.length > 0) return { is: "on", shows };
  const readyAt = order.readyAt ?? order.placedAt ?? now;
  const isItsDay = order.holdUntil === day || firstLiveDay(shop, readyAt) === day;
  const from = liveFrom(shop, day);
  // The notice comes after two minutes, because the shop may take it back until then.
  const isHeard = now.getTime() - readyAt.getTime() >= UNDO_READY_MINUTES * 60_000;
  return isItsDay && isHeard && from !== null && now >= from ? { is: "on", shows } : { is: "waits" };
}

/** Of a card without a phone we know only its address. It stands there, so somebody wants it. */
const isWanted = (c: LiveCardRecord): boolean => c.phone?.wants !== false;
/** The hand-over was a mistake, the shop has let it go again, or somebody has switched the lock screen on again. */
const comesBack = (c: LiveCardRecord): boolean =>
  c.endedHow === "done" || c.endedHow === "stopped" || (c.endedHow === "unwanted" && isWanted(c));

/** What has ended but still stands there, and what ends now. */
function leaving(place: string, cards: readonly LiveCardRecord[], how: LiveEnd): LivePlan[] {
  const leave = cards
    .filter((c) => c.endedHow === null || c.said !== null)
    .map((card) => ({ card, how: card.endedHow ?? how }));
  return leave.length > 0 ? [{ place, screen: null, open: [], leave, begin: [] }] : [];
}

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly secrets: Secrets;
}
const KEY = /^live:([0-9a-f-]{36}):(\d{4}-\d{2}-\d{2})$/;

export function makeLockScreens({ unit, clock, secrets }: Deps) {
  const keyOf = (orderId: string, day: PlainDate) => secrets.sign(`live:${orderId}:${day}`);

  /** All bags of this person at this shop, with what stands on the screen for each. The first one that is on carries the card. */
  async function together(tx: Tx, order: OrderRecord, now: Date) {
    const { day } = localTime(now, order.shop.timeZone);
    const ids = (await tx.arrivals.bagsOf(order)).map((b) => b.id);
    const all = [];
    for (const id of ids.includes(order.id) ? ids : [order.id, ...ids]) {
      const one = id === order.id ? order : await tx.orders.get({ id });
      const cards = await tx.lockScreens.cardsOn(id, day);
      const held = await tx.stops.heldBack(id);
      const standing = await standingOf(tx, one, cards, held, now);
      all.push({ order: one, cards, bags: bagsIn(one, held), standing });
    }
    const first = all.find((a) => a.standing.is === "on") ?? null;
    // Whoever comes for one bag takes the others along, also those whose first day is over.
    const bags = all
      .filter((a) => a === first || (a.standing.is !== "off" && isThere(a.order, now)))
      .reduce((n, a) => n + a.bags, 0);
    return { all, first, bags, day };
  }
  const screenOf = ({ first, bags, day }: Awaited<ReturnType<typeof together>>): OnScreen | null =>
    first?.standing.is === "on"
      ? { order: first.order, bags, day, shows: first.standing.shows, key: keyOf(first.order.id, day) }
      : null;

  async function byKey(tx: Tx, key: string, now: Date): Promise<OrderRecord> {
    const [, id, day] = KEY.exec(secrets.readSigned(key) ?? "") ?? [];
    if (!id) throw new NotFound("order");
    const order = await tx.orders.get({ id });
    // Yesterday's card says nothing anymore.
    if (localTime(now, order.shop.timeZone).day !== day)
      throw new Refused("too_late", { status: order.status });
    return order;
  }

  /** On every phone of them, and for all their bags at this shop. */
  async function notToday(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
    const { all, day } = await together(tx, order, now);
    for (const { order: one } of all) if (isThere(one, now)) await tx.lockScreens.notToday(one, day, now);
  }

  return {
    /** What belongs on the screen for this order, or for the other bags of the same person there. null: nothing today. */
    look: (number: string): Promise<OnScreen | null> =>
      unit.look(SYSTEM, async (tx) => {
        const now = clock.now();
        return screenOf(await together(tx, await tx.orders.get({ number }), now));
      }),

    /** All that belongs on this phone now. The app asks when it opens, and puts right what a lost message has left behind. */
    cardsFor: (o: {
      readonly userId: string | null;
      readonly checkoutIds: readonly string[];
    }): Promise<OnScreen[]> =>
      unit.look(SYSTEM, async (tx) => {
        const now = clock.now();
        const cards = new Map<string, OnScreen>();
        for (const number of await tx.lockScreens.numbersOf({ ...o, now })) {
          const screen = screenOf(await together(tx, await tx.orders.get({ number }), now));
          if (screen) cards.set(screen.order.number, screen);
        }
        return [...cards.values()];
      }),

    /** For each of their orders at this shop: what it says, where it has to begin, and what has to leave. */
    plan: (orderId: string): Promise<readonly LivePlan[]> =>
      unit.run(SYSTEM, async (tx): Promise<LivePlan[]> => {
        const now = clock.now();
        const order = await tx.orders.get({ id: orderId });
        if (isOwnTest(order) || order.fulfillment !== "pickup") {
          const { day } = localTime(now, order.shop.timeZone);
          const cards = await tx.lockScreens.cardsOn(orderId, day);
          return leaving(livePlace(order.number, day), cards, "stopped");
        }
        const group = await together(tx, order, now);
        const screen = screenOf(group);
        const plans: LivePlan[] = [];
        for (const { order: one, cards, standing } of group.all) {
          const isFirst = one === group.first?.order;
          if (isFirst && cards.some(comesBack)) await tx.lockScreens.reopen(one.id, group.day, now);
          const place = livePlace(one.number, group.day);
          if (!isFirst) {
            plans.push(...leaving(place, cards, standing.is === "off" ? standing.how : "stopped"));
            continue;
          }
          const there = (await tx.lockScreens.cardsOn(one.id, group.day)).filter((c) => c.endedHow === null);
          const has = new Set(cards.flatMap((c) => c.phone?.id ?? []));
          const begin = (await tx.lockScreens.phonesOf(one)).filter(
            (p) => p.wants && !has.has(p.id) && (p.platform === "android" || p.liveToken !== null),
          );
          plans.push({
            place,
            screen,
            open: there.filter(isWanted),
            leave: there.filter((c) => !isWanted(c)).map((card) => ({ card, how: "unwanted" as const })),
            begin,
          });
        }
        return plans;
      }),

    begin: (orderId: string, day: PlainDate, phone: LivePhone): Promise<LiveCardRecord | null> =>
      unit.run(SYSTEM, (tx) => tx.lockScreens.begin({ orderId, day, phone, at: clock.now() })),

    /** What it says now, and when we look again. Apple's eight hours count from `begunAt`. */
    said: (card: LiveCardRecord, said: string, turns: Date | null): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const again = new Date(card.begunAt.getTime() + LIVE.againAfter);
        const next = card.platform === "ios" && (turns === null || again < turns) ? again : turns;
        await tx.lockScreens.said(card.id, { said, turns: next });
      }),
    /** It has stood there for almost eight hours: the next round begins it once more. */
    isOld: (card: LiveCardRecord): boolean =>
      card.platform === "ios" && clock.now().getTime() - card.begunAt.getTime() >= LIVE.againAfter,
    renew: (card: LiveCardRecord): Promise<void> =>
      unit.run(SYSTEM, (tx) =>
        tx.lockScreens.said(card.id, { said: null, turns: clock.now(), at: clock.now() }),
      ),
    end: (card: LiveCardRecord, how: LiveEnd): Promise<void> =>
      unit.run(SYSTEM, (tx) => tx.lockScreens.end(card.id, how, clock.now())),
    due: (): Promise<readonly string[]> => unit.look(SYSTEM, (tx) => tx.lockScreens.due(clock.now())),

    /** "I am coming today" and "Not today". `phone`: the one in their hand shows it by itself, so nothing is sent to it. */
    setToday: (number: string, isComing: boolean, phone: string | null): Promise<OnScreen | null> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const order = await tx.orders.get({ number });
        if (!isComing) {
          await notToday(tx, order, now);
          return null;
        }
        const { day } = localTime(now, order.shop.timeZone);
        if (!isThere(order, now)) throw new Refused("too_late", { status: order.status });
        await mayLeaveTheShop(tx, order);
        const { all } = await together(tx, order, now);
        for (const { order: one, cards } of all)
          if (cards.some((c) => c.endedHow !== null)) await tx.lockScreens.reopen(one.id, day, now);
        const cards = await tx.lockScreens.cardsOn(order.id, day);
        // From here on it has a card of today, and that is what brings it onto the other phones.
        for (const p of await tx.lockScreens.phonesOf(order)) {
          if (cards.some((c) => c.phone?.id === p.id) || !p.wants) continue;
          const card = await tx.lockScreens.begin({ orderId: order.id, day, phone: p, at: now });
          if (card && p.token === phone)
            await tx.lockScreens.said(card.id, { said: "by the phone", turns: now });
        }
        const seen = await together(tx, order, now);
        const screen = screenOf(seen);
        if (screen) return screen;
        // A phone without our notices has no card of ours. It still shows it.
        const shows = liveShows(order.shop, await hereNow(tx, order, now), now);
        if (shows.now.says === "closed")
          throw new Refused("too_late", { status: order.status, why: "closed" });
        const bags = bagsIn(order, await tx.stops.heldBack(order.id));
        return { order, bags, day, shows, key: keyOf(order.id, day) };
      }),

    keepToken: (key: string, phoneToken: string | null, token: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const order = await byKey(tx, key, now);
        const { day } = localTime(now, order.shop.timeZone);
        await tx.lockScreens.keepToken({ orderId: order.id, day, phoneToken, token, at: now });
        // Something may have changed while the address was on its way to us.
        await tx.outbox.add({ kind: "live", about: { orderId: order.id } });
      }),

    keepGuest: (o: {
      readonly checkoutId: string;
      readonly platform: Platform;
      readonly token: string;
      readonly liveToken: string | null;
    }): Promise<void> => unit.run(SYSTEM, (tx) => tx.lockScreens.keepGuest({ ...o, at: clock.now() })),

    /** A tap on the lock screen, or on a button under a notice. The app may be closed, so the key alone says who it is. */
    tap: (key: string, what: "here" | "not_today"): Promise<OnScreen | null> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const order = await byKey(tx, key, now);
        if (what === "not_today") {
          await notToday(tx, order, now);
          return null;
        }
        if (!isAtTheCounter(order, now)) throw new Refused("too_late", { status: order.status });
        await mayLeaveTheShop(tx, order);
        if (order.shop.ringsHere && isOpenNow(order.shop, now)) await ring(tx, order, "counter", now);
        return screenOf(await together(tx, order, now));
      }),
  };
}
export type LockScreensUse = ReturnType<typeof makeLockScreens>;
