import { NotFound, type RoastRecord, type Roasts } from "@hereabouts/core";
import type { Selectable } from "kysely";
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
          .where("status", "in", ["open", "closed"])
          .forNoKeyUpdate()
          .executeTakeFirst();
        return r ? record(r) : null;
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
          .set({ status, roasted_at: roastedAt, roasted_by: roastedBy })
          .where("id", "=", id)
          .execute();
      }),

    move: (id, to) =>
      asSystem(trx, async () => {
        const r = await trx
          .updateTable("roast")
          .set((e) => ({
            // The first day stays written down, however often it moves.
            moved_from: e.fn.coalesce("moved_from", "roast_on"),
            roast_on: to.roastOn,
            cutoff_at: to.orderBy,
            pickup_from: to.pickupFrom,
            boxes_leave_at: to.boxesLeaveAt,
            move_reason: to.reason,
            move_note: to.note,
            status: to.orderBy > to.at ? ("open" as const) : ("closed" as const),
          }))
          .where("id", "=", id)
          .returningAll()
          .executeTakeFirstOrThrow();
        return record(r);
      }),

    lastOf: (productId) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("product_variant")
          .select("ready_roasted_on")
          .where("product_id", "=", productId)
          .where("ready_roasted_on", "is not", null)
          .orderBy("ready_roasted_on", "desc")
          .limit(1)
          .executeTakeFirst();
        return r?.ready_roasted_on ?? null;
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
