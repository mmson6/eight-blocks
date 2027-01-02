import type { HomeShelf } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShelf } from "../home-shelf";
import { asSystem } from "../roles";

const OVER = ["finished", "given_away", "taken_off"];

/** The shelf at home. A row belongs to the person themselves, so the database looks after whose it is. */
export function homeShelfStore(trx: Scoped): HomeShelf {
  return {
    async load(userId, now, lock) {
      if (lock)
        await sql`select pg_advisory_xact_lock(hashtextextended('shelf ' || ${userId}::text, 0))`.execute(
          trx,
        );
      return loadShelf(trx, userId, now);
    },

    async save(userId, bag, to) {
      const now = {
        cups_left: to.cups,
        counted_on: to.on,
        state: to.state,
        frozen_on: to.frozenOn,
        frozen_days: to.frozenDays,
        note: to.note,
        would_buy_again: to.again,
      };
      // The day it was over stays the first one.
      const over = OVER.includes(to.state)
        ? sql<Date>`case when shelf_bag.state = ${to.state} then shelf_bag.finished_at else ${to.at}::timestamptz end`
        : null;
      if (bag.item === null) {
        await trx
          .updateTable("shelf_bag")
          .set({ ...now, finished_at: over })
          .where("id", "=", bag.id)
          .where("user_id", "=", userId)
          .execute();
        return bag.id;
      }
      const { id } = await trx
        .insertInto("shelf_bag")
        .values({
          user_id: userId,
          order_item_id: bag.item,
          product_id: bag.coffeeId,
          coffee_name: bag.name,
          roaster_name: bag.shop,
          roasted_on: bag.roastedOn,
          grams: bag.grams,
          ...now,
          finished_at: OVER.includes(to.state) ? to.at : null,
          created_at: to.at,
        })
        .onConflict((c) =>
          c
            .columns(["order_item_id", "product_id"])
            .where("order_item_id", "is not", null)
            .doUpdateSet({ ...now, finished_at: over }),
        )
        .returning("id")
        .executeTakeFirstOrThrow();
      return id;
    },

    async add(userId, bag, to) {
      await trx
        .insertInto("shelf_bag")
        .values({
          user_id: userId,
          product_id: bag.coffeeId,
          coffee_name: bag.name,
          roaster_name: bag.shop,
          roasted_on: bag.roastedOn,
          grams: bag.grams,
          cups_left: to.cups,
          counted_on: to.on,
          state: to.state,
          created_at: to.at,
        })
        .execute();
    },

    coffee: async (id) =>
      (await asSystem(trx, () =>
        trx
          .selectFrom("product as p")
          .innerJoin("roastery as r", "r.id", "p.roastery_id")
          .select(["p.name", "r.name as shop"])
          .where("p.id", "=", id)
          .where("p.status", "!=", "draft")
          .executeTakeFirst(),
      )) ?? null,

    async brewed(userId, row, b, at) {
      await trx
        .insertInto("brew_log")
        .values({
          shelf_bag_id: row,
          user_id: userId,
          method: b.method,
          coffee_g: b.coffeeGrams,
          verdict: b.verdict,
          created_at: at,
        })
        .execute();
    },
  };
}
