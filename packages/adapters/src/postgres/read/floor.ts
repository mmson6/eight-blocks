import {
  type Clock,
  deviceName,
  hearsOnPhoneAtFirst,
  isAsked,
  isAtTheCounter,
  localTime,
  type MenuCoffee,
  mayHearOnPhone,
  type OrderNow,
  type OrderRecord,
  type OtherDay,
  type PlainDate,
  type ShopDevice,
  shelfPromise,
  TEAM_TOPICS,
  type TeamRole,
  type TeamTopic,
  whenHereAt,
  windowsOn,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu, loadShops } from "../menu";
import { heldBackIn } from "../open-matters";
import { ordersNow } from "../order-now";
import { asSystem } from "../roles";
import { stampOf, stampOfTeam } from "../shop-stamp";
import { loadOrders } from "../stores/orders";
import { shopDeviceStore } from "../stores/shop-devices";
import { mustWorkAt } from "../stores/shops";
import { tabletsAtTheCounter } from "../team-phones";
import { notKeptYet, tickedSince } from "./bench";
import type { At } from "./work-base";

// The floor of a shop: who stands at the counter, whether anything is new, its tablets, and the phones of the team (roasters 2.2, 2.8, 8.7,
// 8.10). A tablet asks for the first one every ten seconds, so it reads as little as possible.

export interface WaitingPerson {
  readonly id: string;
  readonly kind: "counter" | "not_found" | "door";
  readonly since: Date;
  readonly seen: boolean;
  readonly opensAt: Date | null;
  readonly orders: readonly {
    readonly order: OrderRecord;
    readonly state: OrderNow;
    readonly stopped: boolean;
    /** The coffees whose roast was stopped. */
    readonly staysHere: readonly string[];
    /** By the id of the product. */
    readonly coffees: ReadonlyMap<string, MenuCoffee>;
  }[];
}
export interface DeviceNow extends ShopDevice {
  readonly name: string;
  readonly addedAt: Date;
  readonly acts: { readonly name: string; readonly until: Date } | null;
}
export interface PulseNow {
  readonly stamp: string;
  readonly now: Date;
  readonly today: PlainDate;
  readonly isOpen: boolean;
  readonly here: readonly WaitingPerson[];
  readonly aside: readonly {
    readonly order: OrderRecord;
    readonly by: Date;
    /** null: it is a whole pickup. */
    readonly keep: {
      readonly until: PlainDate | null;
      readonly bags: { item: string; bag: number }[];
    } | null;
  }[];
  readonly itsMe: { readonly id: string; readonly device: string; readonly until: Date } | null;
  readonly device: DeviceNow | null;
  readonly isOffToday: boolean;
  readonly tabletRings: boolean;
}
export interface NoteOnPage {
  readonly id: string;
  readonly kind: string;
  readonly title: string;
  readonly body: string;
  readonly opens: string;
  readonly at: Date;
  readonly on: PlainDate;
  readonly isOver: boolean;
}

const NOBODY = {
  here: [],
  aside: [],
  itsMe: null,
  device: null,
  isOffToday: false,
  tabletRings: false,
} satisfies Partial<PulseNow>;

/** After this a bag that was just sold is an ordinary one on the shelf. */
const ASIDE_SHOWN_HOURS = 3;

export function makeFloorPages({ database, clock }: { readonly database: Database; readonly clock: Clock }) {
  const read = <T>(
    at: At,
    work: (trx: Scoped, now: Date) => Promise<T>,
    /** "member": whoever does the taxes sees it, too. */
    as: "staff" | "member" = "staff",
  ): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId, as);
      return work(trx, clock.now());
    });

  const withName = async (trx: Scoped, d: ShopDevice, now: Date): Promise<DeviceNow> => {
    const row = await trx
      .selectFrom("shop_device")
      .select("added_at")
      .where("id", "=", d.id)
      .executeTakeFirst();
    const acts =
      d.actsFor && d.actsUntil && d.actsUntil > now
        ? await trx.selectFrom("auth_user").select("name").where("id", "=", d.actsFor).executeTakeFirst()
        : undefined;
    // A phone of the shop rings with its notices, so it can do that as soon as somebody has allowed them on it.
    const notices =
      d.kind === "phone" && d.userId
        ? await trx
            .selectFrom("device")
            .select("id")
            .where("user_id", "=", d.userId)
            .where("app", "=", "roaster")
            .executeTakeFirst()
        : null;
    return {
      ...d,
      ...(d.kind === "phone" ? { canRing: notices !== undefined, soundGoesTo: null } : {}),
      whenHere: whenHereAt(d),
      name: deviceName(d),
      addedAt: row?.added_at ?? now,
      acts: acts && d.actsUntil ? { name: acts.name, until: d.actsUntil } : null,
    };
  };

  async function waiting(trx: Scoped, now: Date, shopId: string): Promise<WaitingPerson[]> {
    const rows = await trx
      .selectFrom("arrival as a")
      .innerJoin("arrival_order as x", "x.arrival_id", "a.id")
      .select(["a.id", "a.kind", "a.rang_at", "a.seen_at", "a.opens_at", "x.order_id"])
      .where("a.roastery_id", "=", shopId)
      .where("a.ended_at", "is", null)
      .orderBy("a.rang_at")
      .execute();
    if (rows.length === 0) return [];
    const orders = await loadOrders(trx, now, [...new Set(rows.map((r) => r.order_id))]);
    const menu = await loadMenu(trx, now, {
      productIds: [...new Set(orders.flatMap((o) => o.items.map((i) => i.productId)))],
      everything: true,
    });
    const coffees = new Map(menu.map((c) => [c.id, c]));
    const held = await heldBackIn(
      trx,
      orders.map((o) => o.id),
    );
    const stateOf = await ordersNow(trx, orders, now);
    const seen = new Map<string, WaitingPerson>();
    for (const r of rows) {
      const order = orders.find((o) => o.id === r.order_id);
      // Somebody may have given the money back meanwhile, or the bag goes in the mail.
      if (!order || !isAtTheCounter(order, now)) continue;
      const before = seen.get(r.id);
      // With two coffees nobody has to look for the stopped one. If all of it was stopped, the page says so.
      const stays = held.get(order.id) ?? [];
      const goes = order.items.filter((i) => !stays.includes(i.id));
      const one = {
        order: goes.length > 0 ? { ...order, items: goes } : order,
        state: stateOf(order.id),
        stopped: stays.length > 0,
        staysHere: order.items.filter((i) => stays.includes(i.id)).map((i) => i.name),
        coffees,
      };
      seen.set(r.id, {
        id: r.id,
        kind: r.kind,
        since: r.rang_at,
        seen: r.seen_at !== null,
        opensAt: r.opens_at,
        orders: [...(before?.orders ?? []), one],
      });
    }
    return [...seen.values()];
  }

  return {
    pulse: (at: At, me: { readonly userId: string; readonly sessionId: string }): Promise<PulseNow> =>
      read(
        at,
        async (trx, now) => {
          const ofTeam = await stampOfTeam(trx, at.shopId);
          const since = new Date(now.getTime() - ASIDE_SHOWN_HOURS * 3_600_000);
          const ticked = await tickedSince(trx, at.shopId, since);
          return asSystem(trx, async () => {
            const shop = (await loadShops(trx, now, [at.shopId])).get(at.shopId);
            const { day: today, minutes } = localTime(now, shop?.timeZone ?? "UTC");
            const isOpen = shop
              ? windowsOn(shop, today).some((w) => minutes >= w.opens && minutes < w.closes)
              : false;
            const stamp = `${await stampOf(trx, at.shopId, today)}${ofTeam}`;
            // Whoever does the taxes hears that something is new, and that we are there. No name, and nobody at the counter.
            if (at.role === "accountant") {
              return { ...NOBODY, stamp, now, today, isOpen };
            }
            const own = await trx
              .selectFrom("shop_device")
              .select("id")
              .where("user_id", "=", me.userId)
              .where("signed_out_at", "is", null)
              .executeTakeFirst();
            const device = own ? await shopDeviceStore(trx).get(own.id) : null;
            const ask = await trx
              .selectFrom("its_me as i")
              .innerJoin("shop_device as d", "d.id", "i.device_id")
              .select(["i.id", "i.until", "d.kind", "d.place", "d.number"])
              .where("i.user_id", "=", me.userId)
              .where("d.roastery_id", "=", at.shopId)
              .where("i.answer", "is", null)
              .where("i.until", ">", now)
              .orderBy("i.asked_at", "desc")
              .limit(1)
              .executeTakeFirst();
            const off = await trx
              .selectFrom("device as d")
              .innerJoin("device_day as t", "t.device_id", "d.id")
              .select("t.is_off")
              .where("d.session_id", "=", me.sessionId)
              .where("t.roastery_id", "=", at.shopId)
              .where("t.day", "=", today)
              .executeTakeFirst();
            const sold = await trx
              .selectFrom("orders as o")
              .select("o.id")
              .where("o.roastery_id", "=", at.shopId)
              .where("o.status", "in", ["placed", "scheduled"])
              .where("o.placed_at", ">", since)
              .where((e) =>
                e.exists(
                  e
                    .selectFrom("order_item as i")
                    .select("i.id")
                    .whereRef("i.order_id", "=", "o.id")
                    .where("i.roast_id", "is", null)
                    .where("i.quantity", ">", 0),
                ),
              )
              .orderBy("o.placed_at")
              .execute();
            const soldIds = sold.map((s) => s.id);
            const held = await heldBackIn(trx, soldIds);
            const aside = (await loadOrders(trx, now, soldIds)).map((order) => ({
              order,
              held: new Set(held.get(order.id) ?? []),
            }));
            return {
              stamp,
              now,
              today,
              isOpen,
              here: await waiting(trx, now, at.shopId),
              aside: [
                // One of its bags is not there, and the customer is choosing what they want instead.
                ...aside
                  .filter(
                    ({ order: o, held: h }) =>
                      !o.items.every((i) => h.has(i.id)) &&
                      o.status === "placed" &&
                      o.fulfillment === "pickup" &&
                      o.roastId === null &&
                      !o.items.some(isAsked),
                  )
                  .map(({ order }) => ({ order, keep: null })),
                ...notKeptYet(aside, ticked),
              ].map((x) => ({
                ...x,
                by: x.order.placedAt ? shelfPromise(x.order.shop, x.order.placedAt) : now,
              })),
              itsMe: ask ? { id: ask.id, device: deviceName(ask), until: ask.until } : null,
              device: device ? await withName(trx, device, now) : null,
              isOffToday: off?.is_off ?? false,
              tabletRings: (await tabletsAtTheCounter(trx, at.shopId, now)).some((t) => t.canBeHeard),
            };
          });
        },
        "member",
      ),

    devices: (at: At): Promise<{ readonly now: Date; readonly devices: readonly DeviceNow[] }> =>
      read(at, (trx, now) =>
        asSystem(trx, async () => {
          const devices: DeviceNow[] = [];
          for (const d of await shopDeviceStore(trx).of(at.shopId)) devices.push(await withName(trx, d, now));
          return { now, devices };
        }),
      ),

    /** The same for our own page about a shop. */
    devicesForUs: (shopId: string): Promise<readonly DeviceNow[]> =>
      withLook(database, { kind: "system" }, async (trx) => {
        const devices: DeviceNow[] = [];
        for (const d of await shopDeviceStore(trx).of(shopId))
          devices.push(await withName(trx, d, clock.now()));
        return devices;
      }),

    /** Whoever may see more than staff can: they say "It is me" on their own phone. */
    people: (at: At): Promise<readonly { readonly id: string; readonly name: string }[]> =>
      read(at, (trx) =>
        asSystem(trx, async () =>
          trx
            .selectFrom("roastery_member as m")
            .innerJoin("auth_user as u", "u.id", "m.user_id")
            .select(["u.id", "u.name"])
            .where("m.roastery_id", "=", at.shopId)
            .where((e) =>
              e.or([
                e("m.role", "in", ["owner", "manager"]),
                e.and([
                  e("m.role", "=", "staff"),
                  e.or([e("m.sees_review", "=", true), e("m.answers_customers", "=", true)]),
                ]),
              ]),
            )
            .orderBy(sql`case m.role when 'owner' then 0 when 'manager' then 1 else 2 end`)
            .orderBy("m.created_at")
            .execute(),
        ),
      ),

    phoneAlerts: (at: At, userId: string) =>
      read(
        at,
        (trx, now) =>
          asSystem(trx, async () => {
            const rows = await trx
              .selectFrom("phone_alert")
              .select(["topic", "enabled"])
              .where("roastery_id", "=", at.shopId)
              .where("user_id", "=", userId)
              .execute();
            const away = await trx
              .selectFrom("on_vacation")
              .select(["user_id", "until"])
              .where("user_id", "in", (q) =>
                q.selectFrom("roastery_member").select("user_id").where("roastery_id", "=", at.shopId),
              )
              .execute();
            const shop = (await loadShops(trx, now, [at.shopId])).get(at.shopId);
            const today = localTime(now, shop?.timeZone ?? "UTC").day;
            const leads = await trx
              .selectFrom("roastery_member as m")
              .innerJoin("device as d", "d.user_id", "m.user_id")
              .select("m.user_id")
              .distinct()
              .where("m.roastery_id", "=", at.shopId)
              .where("m.role", "in", ["owner", "manager"])
              .where("d.app", "=", "roaster")
              .execute();
            const tablet = await trx
              .selectFrom("shop_device")
              .select("id")
              .where("roastery_id", "=", at.shopId)
              .where("signed_out_at", "is", null)
              .where("kind", "=", "tablet")
              .where("place", "in", ["counter", "all"])
              .limit(1)
              .executeTakeFirst();
            const isAway = (id: string) => away.some((a) => a.user_id === id && a.until > today);
            const role: TeamRole = at.role;
            return {
              alerts: TEAM_TOPICS.filter((t) => mayHearOnPhone(t, role)).map(
                (topic): { topic: TeamTopic; on: boolean } => ({
                  topic,
                  on: rows.find((r) => r.topic === topic)?.enabled ?? hearsOnPhoneAtFirst(topic, role),
                }),
              ),
              vacationUntil: away.find((a) => a.user_id === userId && a.until > today)?.until ?? null,
              someoneElseCanAnswer: leads.some((l) => l.user_id !== userId && !isAway(l.user_id)),
              hasTablet: tablet !== undefined,
            };
          }),
        "member",
      ),

    notes: (
      at: At,
      userId: string,
    ): Promise<{ readonly today: PlainDate; readonly notes: readonly NoteOnPage[] }> =>
      read(
        at,
        (trx, now) =>
          asSystem(trx, async () => {
            const r = await trx
              .selectFrom("roastery")
              .select("timezone")
              .where("id", "=", at.shopId)
              .executeTakeFirstOrThrow();
            const mine: Readonly<Record<TeamRole, readonly ("counter" | "leads" | "owner" | "everybody")[]>> =
              {
                owner: ["counter", "leads", "owner", "everybody"],
                manager: ["counter", "leads", "everybody"],
                staff: ["counter", "everybody"],
                accountant: ["everybody"],
              };
            const rows = await trx
              .selectFrom("shop_note")
              .select(["id", "kind", "title", "body", "opens", "created_at", "ended_at"])
              .where("roastery_id", "=", at.shopId)
              .where((e) =>
                e.or([
                  e("audience", "in", [...mine[at.role]]),
                  e.and([e("audience", "=", "one"), e("user_id", "=", userId)]),
                ]),
              )
              .orderBy("created_at", "desc")
              .orderBy("id")
              .limit(200)
              .execute();
            return {
              today: localTime(now, r.timezone).day,
              notes: rows.map((n) => ({
                id: n.id,
                kind: n.kind,
                title: n.title,
                body: n.body,
                opens: n.opens,
                at: n.created_at,
                on: localTime(n.created_at, r.timezone).day,
                isOver: n.ended_at !== null,
              })),
            };
          }),
        "member",
      ),

    otherDays: (at: At, day: PlainDate | null) =>
      read(at, (trx, now) =>
        asSystem(trx, async () => {
          const shop = (await loadShops(trx, now, [at.shopId])).get(at.shopId);
          const today = localTime(now, shop?.timeZone ?? "UTC").day;
          const all: readonly OtherDay[] = (shop?.otherDays ?? []).filter((o) => o.day >= today);
          return {
            days: all,
            of: day ? (all.find((o) => o.day === day) ?? null) : null,
            usual: shop && day ? windowsOn({ ...shop, otherDays: [] }, day) : [],
            mailComesAt: shop?.mailComesAt ?? null,
          };
        }),
      ),
  };
}
