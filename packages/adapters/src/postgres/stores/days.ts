import {
  type Days,
  localTime,
  NotFound,
  type PlannedRoast,
  type RhythmRecord,
  type Who,
} from "@hereabouts/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShops, minutesOf } from "../menu";
import { openRoastsAhead } from "../roasts-ahead";
import { asSystem } from "../roles";
import { mustWorkAt } from "./shops";

/** Minutes after midnight, as the database writes a time. */
export const clockTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "Every Tuesday", with the coffees that are roasted on it. */
export async function loadRhythms(trx: Scoped, shopId: string): Promise<RhythmRecord[]> {
  const rows = await trx
    .selectFrom("roast_schedule")
    .selectAll()
    .where("roastery_id", "=", shopId)
    // The week starts on Monday.
    .orderBy(sql`(weekday + 6) % 7`)
    .execute();
  const coffees = await trx
    .selectFrom("product_roast_day as d")
    .innerJoin("product as p", "p.id", "d.product_id")
    .select(["d.roast_schedule_id", "p.id"])
    .where("p.roastery_id", "=", shopId)
    .where("p.status", "!=", "archived")
    .orderBy("p.sort_order")
    .execute();
  return rows.map((r) => ({
    id: r.id,
    weekday: r.weekday,
    everyWeeks: r.every_weeks,
    firstOn: r.first_on,
    closes: { daysBefore: r.cutoff_days_before, at: minutesOf(r.cutoff_local) },
    pickup: { daysAfter: r.pickup_days_after, at: minutesOf(r.pickup_from_local) },
    boxesLeave: {
      daysAfter: r.boxes_leave_days_after,
      at: r.boxes_leave_local === null ? null : minutesOf(r.boxes_leave_local),
    },
    maxBags: r.max_bags,
    coffees: coffees.filter((c) => c.roast_schedule_id === r.id).map((c) => c.id),
  }));
}

/** Roasts from this day on that are not done, with what is ordered in them. */
export function loadPlanned(trx: Scoped, shopId: string, from: string): Promise<PlannedRoast[]> {
  return asSystem(trx, async () => {
    const roasts = await trx
      .selectFrom("roast")
      .selectAll()
      .where("roastery_id", "=", shopId)
      .where("roast_on", ">=", from as never)
      .where("status", "in", ["open", "closed"])
      .orderBy("roast_on")
      .execute();
    if (roasts.length === 0) return [];
    const orders = await trx
      .selectFrom("orders as o")
      .innerJoin("order_item as i", "i.order_id", "o.id")
      .select([
        "o.roast_id",
        (e) => e.fn.count<string>("o.id").distinct().as("orders"),
        (e) => e.fn.sum<string>("i.quantity").as("bags"),
        (e) =>
          e.fn.count<string>("o.id").distinct().filterWhere("o.fulfillment", "=", "shipping").as("boxes"),
      ])
      .where(
        "o.roast_id",
        "in",
        roasts.map((r) => r.id),
      )
      // A draft is paid in a minute or never, but until then its roast must not vanish.
      .where("o.status", "in", ["draft", "placed", "scheduled"])
      .groupBy("o.roast_id")
      .execute();
    return roasts.map((r) => {
      const o = orders.find((x) => x.roast_id === r.id);
      return {
        id: r.id,
        on: r.roast_on,
        rhythmId: r.roast_schedule_id,
        orderBy: r.cutoff_at,
        pickupFrom: r.pickup_from,
        boxesLeaveAt: r.boxes_leave_at ?? r.pickup_from,
        isExtra: r.is_extra,
        hasMoved: r.moved_from !== null,
        orders: Number(o?.orders ?? 0),
        bags: Number(o?.bags ?? 0),
        boxes: Number(o?.boxes ?? 0),
      };
    });
  });
}

/** The rhythm itself is written as the person. Real roasts are ours, so the team is asked for first. */
export function dayStore(trx: Scoped, who: Who, now: () => Date): Days {
  return {
    rhythms: (shopId) => loadRhythms(trx, shopId),

    async saveRhythm(shopId, r) {
      const set = {
        weekday: r.weekday,
        every_weeks: r.everyWeeks,
        first_on: r.firstOn,
        cutoff_days_before: r.closes.daysBefore,
        cutoff_local: clockTime(r.closes.at),
        pickup_days_after: r.pickup.daysAfter,
        pickup_from_local: clockTime(r.pickup.at),
        boxes_leave_days_after: r.boxesLeave.daysAfter,
        boxes_leave_local: r.boxesLeave.at === null ? null : clockTime(r.boxesLeave.at),
        max_bags: r.maxBags,
      };
      let { id } = r;
      if (id) {
        const done = await trx
          .updateTable("roast_schedule")
          .set(set)
          .where("id", "=", id)
          .where("roastery_id", "=", shopId)
          .executeTakeFirst();
        if (done.numUpdatedRows === 0n) throw new NotFound("roast_day");
      } else {
        const row = await trx
          .insertInto("roast_schedule")
          .values({ roastery_id: shopId, ...set })
          .returning("id")
          .executeTakeFirstOrThrow();
        id = row.id;
      }
      await trx.deleteFrom("product_roast_day").where("roast_schedule_id", "=", id).execute();
      if (r.coffees.length > 0) {
        const mine = await trx
          .selectFrom("product")
          .select("id")
          .where("roastery_id", "=", shopId)
          .where("id", "in", [...r.coffees])
          .execute();
        if (mine.length !== new Set(r.coffees).size) throw new NotFound("coffee");
        await trx
          .insertInto("product_roast_day")
          .values(mine.map((c) => ({ product_id: c.id, roast_schedule_id: id })))
          .execute();
      }
      return id;
    },

    async deleteRhythm(id) {
      await trx.deleteFrom("roast_schedule").where("id", "=", id).execute();
    },

    async planned(shopId, from) {
      await mustWorkAt(trx, who, shopId);
      return loadPlanned(trx, shopId, from);
    },

    drop: (ids) =>
      asSystem(trx, async () => {
        if (ids.length === 0) return;
        // An order that nobody finished may still point at it. Then the roast stays and is only closed.
        const used = await trx
          .selectFrom("orders")
          .select("roast_id")
          .where("roast_id", "in", [...ids])
          .union(
            trx
              .selectFrom("order_item")
              .select("roast_id")
              .where("roast_id", "in", [...ids]),
          )
          .execute();
        const stays = new Set(used.map((u) => u.roast_id));
        const goes = ids.filter((id) => !stays.has(id));
        if (goes.length > 0) await trx.deleteFrom("roast").where("id", "in", goes).execute();
        if (stays.size > 0) {
          await trx
            .updateTable("roast")
            .set({ status: "cancelled", off_because: "not_planned" })
            .where(
              "id",
              "in",
              [...stays].filter((id) => id !== null),
            )
            .execute();
        }
      }),

    async openAhead(shopId) {
      await mustWorkAt(trx, who, shopId, "manager");
      await asSystem(trx, () => openRoastsAhead(trx, now(), shopId));
    },

    async addExtra(shopId, r) {
      await mustWorkAt(trx, who, shopId, "manager");
      return asSystem(trx, async () => {
        const row = await trx
          .insertInto("roast")
          .values({
            roastery_id: shopId,
            roast_on: r.on,
            cutoff_at: r.orderBy,
            pickup_from: r.pickupFrom,
            boxes_leave_at: r.boxesLeaveAt,
            max_bags: r.maxBags,
            is_extra: true,
          })
          // One that was called off and forgotten makes room.
          .onConflict((c) =>
            c
              .columns(["roastery_id", "roast_on"])
              .doUpdateSet({
                cutoff_at: r.orderBy,
                pickup_from: r.pickupFrom,
                boxes_leave_at: r.boxesLeaveAt,
                max_bags: r.maxBags,
                is_extra: true,
                status: "open",
                off_because: null,
              })
              .where("roast.status", "=", "cancelled"),
          )
          .returning("id")
          .executeTakeFirst();
        if (!row) throw new NotFound("roast");
        await trx.deleteFrom("roast_product").where("roast_id", "=", row.id).execute();
        const mine = await trx
          .selectFrom("product")
          .select("id")
          .where("roastery_id", "=", shopId)
          .where("id", "in", [...r.coffees])
          .execute();
        if (mine.length === 0) throw new NotFound("coffee");
        await trx
          .insertInto("roast_product")
          .values(mine.map((c) => ({ roast_id: row.id, product_id: c.id })))
          .execute();
        return row.id;
      });
    },

    async off(shopId, from) {
      const rows = await trx
        .selectFrom("closure")
        .selectAll()
        .where("roastery_id", "=", shopId)
        .where("ends_on", ">=", from)
        .orderBy("starts_on")
        .execute();
      return rows.map((r) => ({ id: r.id, from: r.starts_on, until: r.ends_on, reason: r.reason }));
    },

    async addOff(shopId, off) {
      const row = await trx
        .insertInto("closure")
        .values({ roastery_id: shopId, starts_on: off.from, ends_on: off.until, reason: off.reason })
        .returning("id")
        .executeTakeFirstOrThrow();
      return row.id;
    },

    async deleteOff(shopId, id) {
      const done = await trx
        .deleteFrom("closure")
        .where("id", "=", id)
        .where("roastery_id", "=", shopId)
        .executeTakeFirst();
      return done.numDeletedRows > 0n;
    },

    async waitingPast(shopId, day) {
      await mustWorkAt(trx, who, shopId);
      return asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("orders")
          .select("id")
          .where("roastery_id", "=", shopId)
          .where("status", "=", "ready")
          .where("fulfillment", "=", "pickup")
          .where("hold_until", ">=", day)
          .execute();
        return rows.map((r) => r.id);
      });
    },

    async saveMachine(shopId, m) {
      const set = {
        name: m.name,
        largest_batch_lb: m.largestLb,
        smallest_batch_lb: m.smallestLb,
        batches_an_hour: m.anHour,
        batches_a_day: m.aDay,
        updated_at: now(),
      };
      await trx
        .insertInto("roaster_machine")
        .values({ roastery_id: shopId, ...set })
        .onConflict((c) => c.column("roastery_id").doUpdateSet(set))
        .execute();
    },

    shopsThatRoast: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("roast_schedule as s")
          .innerJoin("roastery as r", "r.id", "s.roastery_id")
          .select("r.id")
          .distinct()
          .where("r.status", "in", ["onboarding", "active", "paused"])
          .execute();
        return rows.map((r) => r.id);
      }),
  };
}

/** "Today" at the shop. */
export async function todayAt(trx: Scoped, now: Date, shopId: string) {
  const shop = (await loadShops(trx, now, [shopId])).get(shopId);
  if (!shop) throw new NotFound("roastery");
  return { shop, today: localTime(now, shop.timeZone).day };
}
