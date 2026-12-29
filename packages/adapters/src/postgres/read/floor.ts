import {
  type Clock,
  deviceName,
  hearsOnPhoneAtFirst,
  localTime,
  type MenuCoffee,
  mayHearOnPhone,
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
import { asSystem } from "../roles";
import { loadOrders } from "../stores/orders";
import { shopDeviceStore } from "../stores/shop-devices";
import { mustWorkAt } from "../stores/shops";
import { tabletsAtTheCounter } from "../team-phones";
import type { At } from "./work";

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
    readonly stopped: boolean;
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
  readonly aside: readonly { readonly order: OrderRecord; readonly by: Date }[];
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

/** After this a bag that was just sold is an ordinary one on the shelf. */
const ASIDE_SHOWN_HOURS = 3;

/**
 * A word that is another one as soon as something of this shop has changed. `xmin` is the number of the last change of a row, which the
 * database keeps by itself, so nothing has to be remembered anywhere else.
 */
const stampOf = async (trx: Scoped, shopId: string, today: PlainDate): Promise<string> => {
  const { rows } = await sql<{ stamp: string }>`
    select md5(concat_ws('|',
      ${today}::text,
      (select r.xmin::text from roastery r where r.id = ${shopId}),
      (select string_agg(o.xmin::text, '' order by o.id) from orders o where o.roastery_id = ${shopId}
        and (o.status in ('placed', 'scheduled', 'roasted', 'ready', 'expired')
             or o.fulfilled_at > now() - interval '20 hours')),
      (select string_agg(x.xmin::text, '' order by x.id) from roast x where x.roastery_id = ${shopId} and x.roast_on >= ${today}::date - 2),
      (select sum(('x' || substr(md5(p.xmin::text || p.id::text), 1, 8))::bit(32)::bigint)::text from product p where p.roastery_id = ${shopId}),
      (select sum(('x' || substr(md5(v.xmin::text || v.id::text), 1, 8))::bit(32)::bigint)::text
         from product_variant v join product p on p.id = v.product_id where p.roastery_id = ${shopId}),
      (select string_agg(w.xmin::text, '' order by w.roast_id, w.product_id) from roast_without w join roast x on x.id = w.roast_id
        where x.roastery_id = ${shopId} and x.roast_on >= ${today}::date),
      (select string_agg(a.xmin::text, '' order by a.id) from arrival a where a.roastery_id = ${shopId} and a.ended_at is null),
      (select count(*)::text || max(n.created_at)::text || max(n.ended_at)::text from shop_note n where n.roastery_id = ${shopId}),
      (select string_agg(d.xmin::text, '' order by d.day) from other_day d where d.roastery_id = ${shopId} and d.day >= ${today}::date),
      (select string_agg(s.xmin::text, '' order by s.id) from shipment s join orders o on o.id = s.order_id
        where o.roastery_id = ${shopId} and s.created_at > now() - interval '14 days'),
      (select string_agg(r.xmin::text, '' order by r.id) from problem_report r join orders o on o.id = r.order_id
        where o.roastery_id = ${shopId} and r.created_at > now() - interval '21 days'),
      (select string_agg(w.xmin::text, '' order by w.id) from wholesale_order w where w.roastery_id = ${shopId}
        and w.status in ('asked', 'placed'))
    )) as stamp`.execute(trx);
  return rows[0]?.stamp ?? "";
};

/** The same for what only the team may read: weights, the order of the roast, and the ticks at the packing table. */
const stampOfTeam = async (trx: Scoped, shopId: string): Promise<string> => {
  const { rows } = await sql<{ stamp: string }>`
    select md5(concat_ws('|',
      (select count(*)::text || max(b.packed_at)::text from packed_bag b where b.roastery_id = ${shopId}),
      (select string_agg(w.xmin::text, '' order by w.roast_id, w.product_id, w.number) from batch_in_work w where w.roastery_id = ${shopId}),
      (select string_agg(o.xmin::text, '' order by o.place) from roast_order o where o.roastery_id = ${shopId}),
      (select count(*)::text || max(b.created_at)::text || max(b.corrected_at)::text from roast_batch b
        where b.roastery_id = ${shopId} and b.roasted_at > now() - interval '3 days')
    )) as stamp`.execute(trx);
  return rows[0]?.stamp ?? "";
};

export function makeFloorPages({ database, clock }: { readonly database: Database; readonly clock: Clock }) {
  const read = <T>(at: At, work: (trx: Scoped, now: Date) => Promise<T>): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId);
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
    return {
      ...d,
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
    const { rows: stopped } = await sql<{ order_id: string }>`
      select distinct i.order_id from order_item i join product_variant v on v.id = i.product_variant_id
      join batch_stop s on s.product_id = v.product_id and s.roasted_on = i.roasted_on and s.reopened_at is null
      where i.order_id in (${sql.join(orders.map((o) => o.id))})`.execute(trx);
    const seen = new Map<string, WaitingPerson>();
    for (const r of rows) {
      const order = orders.find((o) => o.id === r.order_id);
      if (!order || order.status === "fulfilled") continue;
      const before = seen.get(r.id);
      const one = { order, stopped: stopped.some((s) => s.order_id === order.id), coffees };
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
      read(at, async (trx, now) => {
        const ofTeam = await stampOfTeam(trx, at.shopId);
        return asSystem(trx, async () => {
          const shop = (await loadShops(trx, now, [at.shopId])).get(at.shopId);
          const { day: today, minutes } = localTime(now, shop?.timeZone ?? "UTC");
          const isOpen = shop
            ? windowsOn(shop, today).some((w) => minutes >= w.opens && minutes < w.closes)
            : false;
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
            .selectFrom("orders")
            .select("id")
            .where("roastery_id", "=", at.shopId)
            .where("status", "=", "placed")
            .where("fulfillment", "=", "pickup")
            .where("roast_id", "is", null)
            .where("placed_at", ">", new Date(now.getTime() - ASIDE_SHOWN_HOURS * 3_600_000))
            .orderBy("placed_at")
            .execute();
          const aside = await loadOrders(
            trx,
            now,
            sold.map((s) => s.id),
          );
          return {
            stamp: `${await stampOf(trx, at.shopId, today)}${ofTeam}`,
            now,
            today,
            isOpen,
            here: await waiting(trx, now, at.shopId),
            aside: aside.map((order) => ({
              order,
              by: order.placedAt ? shelfPromise(order.shop, order.placedAt) : now,
            })),
            itsMe: ask ? { id: ask.id, device: deviceName(ask), until: ask.until } : null,
            device: device ? await withName(trx, device, now) : null,
            isOffToday: off?.is_off ?? false,
            tabletRings: (await tabletsAtTheCounter(trx, at.shopId, now)).some((t) => t.canBeHeard),
          };
        });
      }),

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
      read(at, (trx, now) =>
        asSystem(trx, async () => {
          const rows = await trx
            .selectFrom("phone_alert")
            .select(["topic", "enabled"])
            .where("roastery_id", "=", at.shopId)
            .where("user_id", "=", userId)
            .execute();
          const away = await trx.selectFrom("on_vacation").select(["user_id", "until"]).execute();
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
      ),

    notes: (
      at: At,
      userId: string,
    ): Promise<{ readonly today: PlainDate; readonly notes: readonly NoteOnPage[] }> =>
      read(at, (trx, now) =>
        asSystem(trx, async () => {
          const r = await trx
            .selectFrom("roastery")
            .select("timezone")
            .where("id", "=", at.shopId)
            .executeTakeFirstOrThrow();
          const mine: Readonly<Record<TeamRole, readonly ("counter" | "leads" | "owner" | "everybody")[]>> = {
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
export type FloorPages = ReturnType<typeof makeFloorPages>;
