import { nextOpenDay } from "../../orders/hold";
import { type RoastRhythm, roastDays } from "../../orders/roast-days";
import { localTime } from "../../shared/local-time";
import { addDays, daysBetween, type PlainDate, weekday } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { type MenuShop, openDaysOf } from "../menu";
import { oneByOne } from "../one-by-one";
import { may } from "../orders/may";
import { timesOn } from "../orders/moving";
import type { Member } from "../orders/shop";
import type { By, Tx } from "../tx";
import { asPerson, lookAtCoffee, publish, type ShopToolDeps } from "./coffees";
import { laterAtTheDoor } from "./other-days";

// Roast days, days off and the roaster (docs/OWNERS.md, part 5). A roast that has orders keeps its times, because
// customers have read them. The empty ones are made anew after every change.

export interface RhythmRecord extends RoastRhythm {
  /** Coffees that are roasted on it. */
  readonly coffees: readonly string[];
}
export interface PlannedRoast {
  readonly id: string;
  readonly on: PlainDate;
  readonly rhythmId: string | null;
  readonly orderBy: Date;
  readonly pickupFrom: Date;
  readonly boxesLeaveAt: Date;
  readonly isExtra: boolean;
  /** Not on the day that the plan of the shop had for it. */
  readonly hasMoved: boolean;
  readonly orders: number;
  readonly bags: number;
  readonly boxes: number;
}
export interface OffRecord {
  readonly id: string;
  readonly from: PlainDate;
  readonly until: PlainDate;
  readonly reason: string | null;
}
export interface MachineRecord {
  readonly name: string | null;
  readonly largestLb: number;
  readonly smallestLb: number;
  readonly anHour: number;
  readonly aDay: number;
}

export interface Days {
  rhythms(shopId: string): Promise<readonly RhythmRecord[]>;
  saveRhythm(shopId: string, r: Omit<RhythmRecord, "id"> & { readonly id: string | null }): Promise<string>;
  deleteRhythm(id: string): Promise<void>;
  /** Roasts from this day on that are not done, with what is ordered in them. */
  planned(shopId: string, from: PlainDate): Promise<readonly PlannedRoast[]>;
  /**
   * Takes roasts without an order out of the calendar. The rows stay: orders of cafés, regular orders and the shop's own bags hang on
   * them, and if the plan has their day (`openAhead`) they are there again, with all of that.
   */
  unplan(ids: readonly string[]): Promise<void>;
  /** Turns the rhythms into real days, some weeks ahead. */
  openAhead(shopId: string): Promise<void>;
  addExtra(
    shopId: string,
    roast: {
      readonly on: PlainDate;
      readonly orderBy: Date;
      readonly pickupFrom: Date;
      readonly boxesLeaveAt: Date;
      readonly maxBags: number | null;
      readonly coffees: readonly string[];
    },
  ): Promise<string>;
  off(shopId: string, from: PlainDate): Promise<readonly OffRecord[]>;
  addOff(shopId: string, off: Omit<OffRecord, "id">): Promise<string>;
  deleteOff(shopId: string, id: string): Promise<boolean>;
  /** Orders whose bags wait at the counter until this day or longer. */
  waitingPast(shopId: string, day: PlainDate): Promise<readonly string[]>;
  saveMachine(shopId: string, machine: MachineRecord): Promise<void>;
  /** Shops with a roast rhythm, for the job of the night. */
  shopsThatRoast(): Promise<readonly string[]>;
}

async function shopAt(tx: Tx, id: string): Promise<MenuShop> {
  const [shop] = await tx.shopping.shops([id]);
  if (!shop) throw new NotFound("roastery");
  return shop;
}

/**
 * Empty roasts get the times of now. Extra ones have times of their own, and those that have moved, too. A roast whose orders have closed is
 * being weighed out, and nothing about it changes anymore.
 */
async function again(tx: Tx, shop: MenuShop, now: Date): Promise<void> {
  const today = localTime(now, shop.timeZone).day;
  const empty = (await tx.days.planned(shop.id, today)).filter(
    (r) => r.orders === 0 && !r.isExtra && !r.hasMoved && r.orderBy > now,
  );
  await tx.days.unplan(empty.map((r) => r.id));
  await tx.days.openAhead(shop.id);
}

/** Coffees that lost their last roast day leave the page, and the page says so. Returns their names. */
async function takeOffPage(tx: Tx, m: Member, now: Date): Promise<string[]> {
  const all = await tx.catalog.of(m.shopId);
  const off: string[] = [];
  for (const c of all) {
    if (c.status !== "published" || !lookAtCoffee(c, all).missing.includes("roast_day")) continue;
    await tx.catalog.change(c.id, { status: "draft" }, m.userId, now);
    off.push(c.name);
  }
  return off;
}

const isOpen = (shop: MenuShop): boolean => shop.status === "active" || shop.status === "paused";

/**
 * Most people type their coffees first and their roast day afterwards. Nothing is sold yet, so a coffee that lacked only the
 * day is on the shelf from now on, and nobody has to open each one again.
 */
async function putOnSale(tx: Tx, m: Member, ids: readonly string[], now: Date): Promise<string[]> {
  const drafts = (await tx.catalog.of(m.shopId)).filter((c) => ids.includes(c.id) && c.status === "draft");
  const on: string[] = [];
  for (const c of drafts) if ((await publish(tx, m, c.id, now)).isOnPage) on.push(c.name);
  return on;
}

export const makeSaveRoastDay =
  ({ unit, clock }: ShopToolDeps) =>
  (
    m: Member,
    r: Omit<RhythmRecord, "id" | "firstOn"> & { readonly id: string | null },
  ): Promise<{
    readonly id: string;
    /** Coffees that lost their last roast day, and left the page with it. */
    readonly offPage: readonly string[];
    /** Before the shop opens: coffees that waited only for a roast day. */
    readonly onSale: readonly string[];
  }> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const shop = await shopAt(tx, m.shopId);
      const all = await tx.days.rhythms(m.shopId);
      if (all.some((x) => x.weekday === r.weekday && x.id !== r.id)) {
        throw new Refused("invalid_request", { field: "weekday", why: "there_already" });
      }
      const before = r.id ? all.find((x) => x.id === r.id) : undefined;
      if (r.id && !before) throw new NotFound("roast_day");
      const today = localTime(now, shop.timeZone).day;
      const first = addDays(today, (r.weekday - weekday(today) + 7) % 7);
      const firstOn = r.everyWeeks === 1 ? null : before?.everyWeeks === 2 ? before.firstOn : first;
      const id = await tx.days.saveRhythm(m.shopId, { ...r, firstOn });
      await again(tx, shop, now);
      const offPage = await takeOffPage(tx, m, now);
      return { id, offPage, onSale: isOpen(shop) ? [] : await putOnSale(tx, m, r.coffees, now) };
    });

/** "Stop roasting on Tuesdays" (Web 8.18). Orders are never left behind: they are moved first. */
export const makeStopRoastDay =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, id: string): Promise<{ readonly offPage: readonly string[] }> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const shop = await shopAt(tx, m.shopId);
      if (!(await tx.days.rhythms(m.shopId)).some((r) => r.id === id)) throw new NotFound("roast_day");
      const today = localTime(now, shop.timeZone).day;
      const mine = (await tx.days.planned(m.shopId, today)).filter((r) => r.rhythmId === id);
      const full = mine.find((r) => r.orders > 0);
      if (full) throw new Refused("too_late", { why: "has_orders", on: full.on, orders: full.orders });
      await tx.days.unplan(mine.map((r) => r.id));
      await tx.days.deleteRhythm(id);
      return { offPage: await takeOffPage(tx, m, now) };
    });

export interface ExtraRoast {
  readonly on: PlainDate;
  readonly closes: RoastRhythm["closes"];
  readonly pickup: RoastRhythm["pickup"];
  readonly maxBags: number | null;
  readonly coffees: readonly string[];
}

/** "One extra roast" (Web 8.6, 8.18). */
export const makeAddExtraRoast =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, o: ExtraRoast): Promise<{ readonly id: string }> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const shop = await shopAt(tx, m.shopId);
      if ((await tx.days.planned(m.shopId, o.on)).some((r) => r.on === o.on)) {
        throw new Refused("invalid_request", { field: "on", why: "there_already" });
      }
      const [day] = roastDays(
        {
          id: "extra",
          weekday: weekday(o.on),
          everyWeeks: 1,
          firstOn: null,
          closes: o.closes,
          pickup: o.pickup,
          boxesLeave: { daysAfter: o.pickup.daysAfter, at: null },
          maxBags: o.maxBags,
        },
        { ...openDaysOf(shop), timeZone: shop.timeZone },
        o.on,
        o.on,
      );
      if (!day) throw new Refused("invalid_request", { field: "on", why: "day_off" });
      if (day.orderBy <= now) throw new Refused("invalid_request", { field: "closesAt", why: "is_over" });
      const id = await tx.days.addExtra(m.shopId, { ...day, on: o.on, coffees: o.coffees });
      return { id };
    });

export interface MoveLook {
  readonly roast: PlannedRoast;
  /** So many orders get another day. */
  readonly hear: number;
  readonly movedBefore: number;
  readonly days: readonly PlainDate[];
  readonly to: {
    readonly on: PlainDate;
    readonly pickupFrom: Date;
    readonly boxesLater: number;
    readonly joins: boolean;
  } | null;
}

/** What happens if this whole roast moves (Web 8.19). */
export const makeLookAtMove =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, roastId: string, on: PlainDate | null): Promise<MoveLook> =>
    unit.look(asPerson(m), async (tx) => {
      const now = clock.now();
      const shop = await shopAt(tx, m.shopId);
      const today = localTime(now, shop.timeZone).day;
      const record = await tx.roasts.get(roastId);
      if (record.roasteryId !== m.shopId) throw new NotFound("roast");
      const planned = await tx.days.planned(m.shopId, addDays(today, -7));
      const roast = planned.find((r) => r.id === roastId);
      if (!roast) throw new Refused("changed_meanwhile");
      const off = new Set(shop.daysOff);
      const near = Array.from({ length: 7 }, (_, i) => addDays(roast.on > today ? roast.on : today, i));
      const others = planned.filter((r) => r.on > roast.on).map((r) => r.on);
      // What was roasted this morning takes no more bags.
      if ((await tx.roasts.on(m.shopId, today))?.status === "roasted") off.add(today);
      const days = [...new Set([...others.slice(0, 3), ...near])]
        .filter((d) => d !== roast.on && d >= today && !off.has(d))
        .sort()
        .slice(0, 9);
      const target = on ?? others[0] ?? days[0] ?? null;
      // Whoever waits for a later roast anyway ("one trip", Web 2.8) hears nothing, unless this one goes behind it.
      const orders = (await tx.orders.ofRoast(roastId, ["placed", "scheduled"])).filter(
        (o) => o.roastId === roastId || (o.roastOn !== null && target !== null && target > o.roastOn),
      );
      let movedBefore = 0;
      for (const o of orders) if ((await tx.choices.asked(o.id)).includes("moved")) movedBefore += 1;
      const there = target ? planned.find((r) => r.on === target) : undefined;
      const times = target ? timesOn({ ...roast, roastOn: roast.on }, target, shop) : null;
      return {
        roast,
        hear: orders.length,
        movedBefore,
        days,
        to:
          target && times
            ? {
                on: target,
                pickupFrom: there?.pickupFrom ?? times.pickupFrom,
                boxesLater: daysBetween(roast.on, target),
                joins: there !== undefined,
              }
            : null,
      };
    });

/** Which roasts would fall into a break: on the day itself, or because their pickup starts in it. */
const touchedBy = (roasts: readonly PlannedRoast[], shop: MenuShop, from: PlainDate, until: PlainDate) =>
  roasts.filter((r) => {
    const pickup = localTime(r.pickupFrom, shop.timeZone).day;
    return (r.on >= from && r.on <= until) || (r.orders > 0 && pickup >= from && pickup <= until);
  });

export const makeLookAtDaysOff =
  ({ unit, clock }: ShopToolDeps) =>
  (
    m: Member,
    from: PlainDate,
    until: PlainDate,
  ): Promise<{
    readonly roasts: readonly PlannedRoast[];
    readonly waiting: number;
    readonly next: PlainDate | null;
  }> =>
    unit.look(asPerson(m), async (tx) => {
      const shop = await shopAt(tx, m.shopId);
      const today = localTime(clock.now(), shop.timeZone).day;
      const planned = await tx.days.planned(m.shopId, today);
      const roasts = touchedBy(planned, shop, from, until);
      return {
        roasts,
        waiting: (await tx.days.waitingPast(m.shopId, from)).length,
        next: planned.find((r) => r.on >= from && !roasts.includes(r))?.on ?? null,
      };
    });

const LONGEST_BREAK_DAYS = 120;

/** "Save" (Web 8.10). A roast with orders is moved first, and a bag that waits is kept as many days longer. */
export const makeAddDaysOff =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, off: Omit<OffRecord, "id">): Promise<{ readonly id: string }> =>
    unit.run(asPerson(m), async (tx) => {
      const now = clock.now();
      const shop = await shopAt(tx, m.shopId);
      const today = localTime(now, shop.timeZone).day;
      if (
        off.until < off.from ||
        off.until < today ||
        daysBetween(off.from, off.until) > LONGEST_BREAK_DAYS
      ) {
        throw new Refused("invalid_request", { field: "until" });
      }
      const touched = touchedBy(await tx.days.planned(m.shopId, today), shop, off.from, off.until);
      const full = touched.filter((r) => r.orders > 0);
      if (full.length > 0) {
        throw new Refused("too_late", { why: "has_orders", roasts: full.map((r) => r.on) });
      }
      const waiting = await tx.days.waitingPast(m.shopId, off.from);
      await tx.days.unplan(touched.map((r) => r.id));
      const id = await tx.days.addOff(m.shopId, off);
      const from = off.from < today ? today : off.from;
      const changed = await shopAt(tx, m.shopId);
      await stillThere(tx, changed, waiting, {
        why: "longer",
        days: daysBetween(from, off.until) + 1,
        m,
        now,
      });
      await laterAtTheDoor(tx, changed, { from, until: off.until }, { by: byMember(m), now });
      return { id };
    });

const byMember = (m: Member): By => ({ kind: "roastery_member", userId: m.userId });
/** These bags wait on the shelf. So many days longer, and never until a day on which nobody can come. */
async function stillThere(
  tx: Tx,
  shop: MenuShop,
  orderIds: readonly string[],
  o: { readonly why: "longer" | "hours"; readonly days: number; readonly m: Member; readonly now: Date },
): Promise<void> {
  const { now } = o;
  for (const orderId of orderIds) {
    const order = await tx.orders.get({ id: orderId });
    if (!order.holdUntil) continue;
    await tx.orders.step(order, {
      to: may(order, "extend_hold", "us", now),
      event: "hold_extended",
      at: now,
      by: byMember(o.m),
      change: { holdUntil: nextOpenDay(addDays(order.holdUntil, o.days), openDaysOf(shop)) },
    });
    const about = { orderId, again: o.why, at: now.toISOString() };
    await tx.outbox.add({ kind: "email", email: "ready", about });
  }
}

export const makeDeleteDaysOff =
  ({ unit, clock }: ShopToolDeps) =>
  (m: Member, id: string): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      if (!(await tx.days.deleteOff(m.shopId, id))) throw new NotFound("days_off");
      await again(tx, await shopAt(tx, m.shopId), clock.now());
    });

/** Other hours every week from now on: for what is planned, for what waits for its roast, and for what stands on the shelf. */
export async function hoursChanged(tx: Tx, m: Member, now: Date): Promise<void> {
  const shop = await shopAt(tx, m.shopId);
  await again(tx, shop, now);
  // Without a counter nobody comes, and whoever has a bag there knows the hours that they have read.
  if (!shop.pickup || shop.hours.length === 0) return;
  const today = localTime(now, shop.timeZone).day;
  const all = { from: today, until: addDays(today, LONGEST_BREAK_DAYS) };
  await laterAtTheDoor(tx, shop, all, { by: byMember(m), now });
  await stillThere(tx, shop, await tx.days.waitingPast(m.shopId, today), { why: "hours", days: 0, m, now });
}

export const makeSaveMachine =
  ({ unit }: ShopToolDeps) =>
  (m: Member, machine: MachineRecord): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      if (machine.smallestLb > machine.largestLb) {
        throw new Refused("invalid_request", { field: "smallestLb" });
      }
      await tx.days.saveMachine(m.shopId, machine);
    });

/** Every night: the calendar of each shop reaches four weeks ahead again. */
export const makeOpenRoastsAhead =
  ({ unit }: Pick<ShopToolDeps, "unit">) =>
  async (): Promise<number> => {
    const shops = await unit.run(SYSTEM, (tx) => tx.days.shopsThatRoast());
    return oneByOne(shops, async (id) => {
      await unit.run(SYSTEM, (tx) => tx.days.openAhead(id));
      return 1;
    });
  };
