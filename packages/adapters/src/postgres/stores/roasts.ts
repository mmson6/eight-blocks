import { NotFound, type PlainDate, plainDate, type RoastRecord, type Roasts } from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShops } from "../menu";
import { asSystem } from "../roles";
import type { DB } from "../schema";

const record = (r: Selectable<DB["roast"]>): RoastRecord => ({
  id: r.id,
  roasteryId: r.roastery_id,
  roastOn: r.roast_on,
  orderBy: r.cutoff_at,
  pickupFrom: r.pickup_from,
  boxesLeaveAt: r.boxes_leave_at ?? r.pickup_from,
  status: r.status,
  roastedAt: r.roasted_at,
});

/** For the moment in which two roasts change places. */
const NO_DAY = plainDate("1900-01-01");

/** Real roast days. Which shop may touch one is asked by the use case, and the orders in it by the database. */
export function roastStore(trx: Scoped, now: () => Date): Roasts {
  return {
    get: (id) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("roast")
          .selectAll()
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!r) throw new NotFound("roast");
        return record(r);
      }),

    shopOf: (id) =>
      asSystem(trx, async () => {
        const r = await trx.selectFrom("roast").select("roastery_id").where("id", "=", id).executeTakeFirst();
        const shop = r && (await loadShops(trx, now(), [r.roastery_id])).get(r.roastery_id);
        if (!shop) throw new NotFound("roast");
        return shop;
      }),

    on: (roasteryId, day) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("roast")
          .selectAll()
          .where("roastery_id", "=", roasteryId)
          .where("roast_on", "=", day)
          .where("status", "!=", "cancelled")
          .forNoKeyUpdate()
          .executeTakeFirst();
        return r ? record(r) : null;
      }),

    askAgain: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("roast").set({ ask_again_at: at }).where("id", "=", id).execute();
      }),
    roastsLate: (shopId) =>
      asSystem(trx, async () => {
        await trx.updateTable("roastery").set({ roasts_late: true }).where("id", "=", shopId).execute();
      }),
    closeEarly: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("roast").set({ cutoff_at: at }).where("id", "=", id).execute();
        // Changes end with the first roast that closes, also when another bag of the order comes out of a later one.
        await trx
          .updateTable("orders")
          .set({ change_until: at })
          .where("id", "in", (q) => q.selectFrom("order_item").select("order_id").where("roast_id", "=", id))
          .where("status", "=", "placed")
          .where("change_until", ">", at)
          .execute();
        // Whoever has not read the amount yet comes along with the next roast (`planNext`).
        await trx
          .updateTable("subscription_turn")
          .set({ charge_at: at })
          .where("roast_id", "=", id)
          .where("status", "=", "set_aside")
          .execute();
      }),

    toClose: (at, waitsFrom) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("roast")
          .select("id")
          .where("status", "=", "open")
          .where("cutoff_at", "<=", at)
          .where(({ or, not, exists, eb, selectFrom }) =>
            or([
              eb("cutoff_at", "<", waitsFrom),
              not(
                exists(
                  selectFrom("subscription_turn as t")
                    .innerJoin("subscription as s", "s.id", "t.subscription_id")
                    .select("t.id")
                    .whereRef("t.roast_id", "=", "roast.id")
                    .where("t.status", "=", "set_aside")
                    .where("s.status", "=", "active"),
                ),
              ),
            ]),
          )
          .orderBy("cutoff_at")
          .limit(200)
          .execute();
        return rows.map((r) => r.id);
      }),

    set: (id, { status, roastedAt, roastedBy }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roast")
          .set({ status, roasted_at: roastedAt, roasted_by: roastedBy, off_because: null })
          .where("id", "=", id)
          .execute();
      }),

    callOff: (id, because) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roast")
          .set({ status: "cancelled", roasted_at: null, roasted_by: null, off_because: because })
          .where("id", "=", id)
          .execute();
      }),

    move: (id, to) =>
      asSystem(trx, async () => {
        const was = await trx.selectFrom("roast").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
        // One that is off may stand on the new day. It goes to the day that becomes free, because a day has one row.
        const off = await trx
          .selectFrom("roast")
          .select("id")
          .where("roastery_id", "=", was.roastery_id)
          .where("roast_on", "=", to.roastOn)
          .where("status", "=", "cancelled")
          .executeTakeFirst();
        if (off) await trx.updateTable("roast").set({ roast_on: NO_DAY }).where("id", "=", off.id).execute();
        const r = await trx
          .updateTable("roast")
          .set({
            // The first day stays written down, however often it moves, until it is there again.
            moved_from: sql<PlainDate | null>`nullif(coalesce(moved_from, roast_on), ${to.roastOn}::date)`,
            roast_on: to.roastOn,
            cutoff_at: to.orderBy,
            pickup_from: to.pickupFrom,
            pickup_was: null,
            boxes_leave_at: to.boxesLeaveAt,
            move_reason: to.reason,
            move_note: to.note,
            status: to.orderBy > to.at ? ("open" as const) : ("closed" as const),
          })
          .where("id", "=", id)
          .returningAll()
          .executeTakeFirstOrThrow();
        const empty = {
          roast_on: was.roast_on,
          cutoff_at: was.cutoff_at,
          pickup_from: was.pickup_was ?? was.pickup_from,
          pickup_was: null,
          boxes_leave_at: was.boxes_leave_at,
          moved_from: null,
          status: "cancelled" as const,
          off_because: "moved" as const,
        };
        if (off) await trx.updateTable("roast").set(empty).where("id", "=", off.id).execute();
        // Its first day belongs to the plan of the shop, which would fill it again tonight.
        else if (was.moved_from === null)
          await trx
            .insertInto("roast")
            .values({ ...empty, roastery_id: was.roastery_id, roast_schedule_id: was.roast_schedule_id })
            .execute();
        return record(r);
      }),

    lastOf: (productId, parts) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ day: PlainDate | null }>`
          select max(d.day) as day from (
            select v.ready_roasted_on as day from product_variant v where v.product_id = ${productId}
            union all
            select i.roasted_on from order_item i join product_variant v on v.id = i.product_variant_id
            where v.product_id = ${productId}) d
          where not exists (select 1 from batch_stop s where s.product_id = any(${[productId, ...parts]}::uuid[])
            and s.roasted_on = d.day and s.reopened_at is null)`.execute(trx);
        return rows[0]?.day ?? null;
      }),

    // As the person themselves: only the team of this shop may.
    setExtra: async ({ roastId, productId, place, grams, by, at }) => {
      if (grams === 0) {
        await trx
          .deleteFrom("roast_extra_line")
          .where("roast_id", "=", roastId)
          .where("product_id", "=", productId)
          .where("place", "=", place)
          .execute();
        return;
      }
      await trx
        .insertInto("roast_extra_line")
        .values({ roast_id: roastId, product_id: productId, place, grams, added_by: by, created_at: at })
        .onConflict((c) =>
          c.columns(["roast_id", "product_id", "place"]).doUpdateSet({ grams, added_by: by, created_at: at }),
        )
        .execute();
    },
  };
}
