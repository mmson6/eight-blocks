import { type DoorWindow, holdUntil, type OtherDay, windowsOn } from "../../orders/hold";
import { readyWhenOpen } from "../../orders/ready-when-open";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { type MenuShop, openDaysOf } from "../menu";
import type { Member } from "../orders/shop";
import type { By, OrderRecord, Tx } from "../tx";

// One day that is not like the others (roasters 8.16): it closes earlier or later, opens later, stays closed, or only has a sentence for
// whoever comes. Anybody on the shift can say so for today, because whoever stands there knows that the power is out.

/** Further ahead are the days off, which also move the roasts. */
const DAYS_AHEAD = 120;

export interface OtherHours {
  readonly isClosed: boolean;
  /** Minutes after midnight. null: as always. */
  readonly opens: number | null;
  readonly closes: number | null;
  readonly note: string | null;
}
/** Both included. */
interface Days {
  readonly from: PlainDate;
  readonly until: PlainDate;
}
export interface OtherDays {
  of(shopId: string, day: PlainDate): Promise<OtherDay | null>;
  set(
    shopId: string,
    day: PlainDate,
    o: OtherHours & { readonly by: string; readonly at: Date },
  ): Promise<void>;
  /** False: it was as usual already. */
  remove(shopId: string, day: PlainDate): Promise<boolean>;
  /** Bags that somebody could pick up on this day: on the shelf, or from a roast that is ready by then. */
  bagsOn(shopId: string, day: PlainDate): Promise<readonly { readonly id: string }[]>;
  /** Every bag that somebody picks up there from this day on, also from roasts to come. */
  allBags(shopId: string, day: PlainDate): Promise<readonly { readonly id: string }[]>;
  /** Boxes that should leave on this day. */
  boxesOn(shopId: string, day: PlainDate): Promise<number>;
  /** Roasts that would be ready in these days, or that wait for the door since then. `planned`: their hour if every day were like the others. */
  roastsReadyIn(
    shopId: string,
    days: Days,
  ): Promise<readonly { readonly id: string; readonly planned: Date; readonly pickupFrom: Date }[]>;
  readyFrom(roastId: string, o: { readonly at: Date; readonly planned: Date }): Promise<void>;
  /** Orders that are not ready yet, and for which the shop has named an hour of their own in these days. */
  ownHoursIn(shopId: string, days: Days): Promise<readonly { readonly id: string; readonly readyBy: Date }[]>;
}
/** What a page says before somebody presses: who has a bag there, who hears of it, and for whom it is the last day. */
export interface OtherDayLook {
  readonly people: number;
  readonly lastDayFor: number;
  readonly boxes: number;
}

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}
const shopAt = async (tx: Tx, id: string): Promise<MenuShop> => {
  const [shop] = await tx.shopping.shops([id]);
  if (!shop) throw new NotFound("roastery");
  return shop;
};

/**
 * Nobody can come while the door is closed. What would be ready then is ready at the next hour at which somebody can, and whoever orders into that roast
 * from now on reads the same. As usual after all: at the hour that was planned.
 */
async function waitForTheDoor(tx: Tx, shop: MenuShop, days: Days, now: Date): Promise<Later[]> {
  const later: Later[] = [];
  for (const { id, planned, pickupFrom: was } of await tx.otherDays.roastsReadyIn(shop.id, days)) {
    // An hour that is over does not come back, and the one that we have named since then stays. Otherwise all of them would be late at once.
    const at = readyWhenOpen(shop, planned > now ? planned : was);
    if (was <= now || at.getTime() === was.getTime()) continue;
    await tx.otherDays.readyFrom(id, { at, planned });
    later.push({ roastId: id, was, at });
  }
  for (const { id, readyBy: was } of await tx.otherDays.ownHoursIn(shop.id, days)) {
    const at = readyWhenOpen(shop, was);
    if (was <= now || at.getTime() === was.getTime()) continue;
    await tx.orders.promise(id, at);
    later.push({ orderId: id, was, at });
  }
  return later;
}
type Later = ({ readonly roastId: string } | { readonly orderId: string }) & {
  readonly was: Date;
  readonly at: Date;
};

/** The shop has days off, or other hours from now on. What is not ready yet waits for the door, and whoever waits for it reads the new hour. */
export async function laterAtTheDoor(
  tx: Tx,
  shop: MenuShop,
  days: Days,
  o: { readonly by: By; readonly now: Date },
): Promise<void> {
  for (const { was, at, ...of } of await waitForTheDoor(tx, shop, days, o.now)) {
    if (at < was) continue;
    const ids =
      "orderId" in of
        ? [of.orderId]
        : (await tx.orders.ofRoast(of.roastId, ["placed", "scheduled", "roasted"]))
            .filter(
              (x) => x.fulfillment === "pickup" && !x.isTest && x.pickupFrom?.getTime() === at.getTime(),
            )
            .map((x) => x.id);
    for (const id of ids) {
      await tx.orders.note(id, "new_time", o.now, o.by, at.toISOString());
      const about = { orderId: id, was: was.toISOString(), at: at.toISOString() };
      await tx.outbox.add({ kind: "email", email: "new_time", about });
    }
  }
}

export function makeOtherDays({ unit, clock }: Deps) {
  /** Staff only for today. The owner and the manager also for a day that is still to come. */
  async function check(tx: Tx, m: Member, day: PlainDate): Promise<{ shop: MenuShop; today: PlainDate }> {
    const shop = await shopAt(tx, m.shopId);
    const { day: today } = localTime(clock.now(), shop.timeZone);
    if (day < today || day > addDays(today, DAYS_AHEAD))
      throw new Refused("invalid_request", { field: "day" });
    if (day !== today && (await tx.team.roleOf(m.shopId, m.userId)) === "staff")
      throw new Refused("not_yours", { needs: "manager" });
    return { shop, today };
  }
  const bags = async (tx: Tx, shopId: string, day: PlainDate): Promise<OrderRecord[]> => {
    const all: OrderRecord[] = [];
    for (const { id } of await tx.otherDays.bagsOn(shopId, day)) all.push(await tx.orders.get({ id }));
    return all;
  };

  return {
    look: (m: Member, day: PlainDate): Promise<OtherDayLook> =>
      unit.look({ kind: "user", userId: m.userId }, async (tx) => {
        await check(tx, m, day);
        const there = await bags(tx, m.shopId, day);
        return {
          people: there.length,
          lastDayFor: there.filter((o) => o.holdUntil === day).length,
          boxes: await tx.otherDays.boxesOn(m.shopId, day),
        };
      }),

    set: (m: Member, day: PlainDate, o: OtherHours): Promise<{ readonly people: number }> =>
      unit.run({ kind: "user", userId: m.userId }, async (tx) => {
        const now = clock.now();
        const { shop, today } = await check(tx, m, day);
        const usual = windowsOn({ ...shop, otherDays: [] }, day);
        const note = o.note?.trim() || null;
        const isOnlyNote = !o.isClosed && o.opens === null && o.closes === null;
        if (isOnlyNote && !note) throw new Refused("invalid_request", { field: "note" });
        if (o.isClosed && (o.opens !== null || o.closes !== null))
          throw new Refused("invalid_request", { field: "closes" });
        // On a day on which it is closed anyway it has to say both.
        const opens = o.opens ?? usual[0]?.opens ?? null;
        const closes = o.closes ?? usual.at(-1)?.closes ?? null;
        if (!o.isClosed && !isOnlyNote && (opens === null || closes === null || opens >= closes))
          throw new Refused("invalid_request", { field: "closes" });
        await tx.otherDays.set(m.shopId, day, { ...o, note, by: m.userId, at: now });
        if (isOnlyNote) return { people: 0 };

        const changedShop = await shopAt(tx, m.shopId);
        // Closed on a day on which it is closed anyway, or only another sentence: nobody has to be told.
        if (isSameDoor(windowsOn(shop, day), windowsOn(changedShop, day))) return { people: 0 };
        const there = await bags(tx, m.shopId, day);
        await waitForTheDoor(tx, changedShop, { from: day, until: day }, now);
        for (const order of there) {
          // Nobody loses their last day because the shop is closed on it.
          if (order.holdUntil === day && isShorter(usual, windowsOn(changedShop, day)))
            await tx.orders.keepUntil(order.id, holdUntil(addDays(day, 1), 2, openDaysOf(changedShop)));
          await tx.outbox.add({
            kind: "email",
            email: "other_hours",
            about: { orderId: order.id, on: day, at: now.toISOString() },
          });
        }
        if (day === today) {
          if (o.isClosed)
            for (const a of await tx.arrivals.openAt(m.shopId)) {
              if (a.kind !== "door") continue;
              await tx.arrivals.end(a.id, "closed", now);
              await tx.outbox.add({
                kind: "note_over",
                about: { shopId: m.shopId, key: `here:${a.id}`, by: m.userId },
              });
            }
          await tx.outbox.add({
            kind: "email",
            email: "closes_early",
            about: {
              roasteryId: m.shopId,
              on: day,
              by: m.userId,
              at: now.toISOString(),
              ...(m.session ? { notFor: m.session } : {}),
            },
          });
        }
        return { people: there.length };
      }),

    /** "As usual after all" */
    remove: (m: Member, day: PlainDate): Promise<void> =>
      unit.run({ kind: "user", userId: m.userId }, async (tx) => {
        const now = clock.now();
        const { shop } = await check(tx, m, day);
        if (!(await tx.otherDays.remove(m.shopId, day))) return;
        const changedShop = await shopAt(tx, m.shopId);
        // Whoever has read that the door stays closed reads that it does not.
        if (isSameDoor(windowsOn(shop, day), windowsOn(changedShop, day))) return;
        await waitForTheDoor(tx, changedShop, { from: day, until: day }, now);
        for (const order of await bags(tx, m.shopId, day))
          await tx.outbox.add({
            kind: "email",
            email: "other_hours",
            about: { orderId: order.id, on: day, at: now.toISOString(), after: "all" },
          });
      }),
  };
}

const isSameDoor = (a: readonly DoorWindow[], b: readonly DoorWindow[]): boolean =>
  a.length === b.length && a.every((w, i) => w.opens === b[i]?.opens && w.closes === b[i]?.closes);
const minutesOf = (windows: readonly { readonly opens: number; readonly closes: number }[]): number =>
  windows.reduce((n, w) => n + w.closes - w.opens, 0);
const isShorter = (
  before: Parameters<typeof minutesOf>[0],
  after: Parameters<typeof minutesOf>[0],
): boolean => minutesOf(after) < minutesOf(before);
