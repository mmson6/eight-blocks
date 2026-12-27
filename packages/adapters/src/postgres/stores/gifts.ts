import type { GiftOfOrder, Gifts } from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { GiftTable } from "../schema";

/** What is known about a gift. After its account is gone, or its time is over, nobody is named any more. */
export const giftFrom = (g: Selectable<GiftTable>): GiftOfOrder => ({
  from: g.from_name,
  to: g.to_name,
  note: g.message,
  asked:
    g.asked_at && g.give_up_at && g.to_email
      ? {
          email: g.to_email,
          letter: g.asks,
          giveUpAt: g.give_up_at,
          again: g.asked_again_at !== null,
          bounced: g.bounced_at !== null,
        }
      : null,
  answeredBy: g.answered_by,
});

/** Coffee for somebody else (Web 12.9). Only the server reads it: a shop sees the names and the note with the order. */
export function giftStore(trx: Scoped): Gifts {
  return {
    begin: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("gift")
          .values({
            order_id: o.orderId,
            from_name: o.from,
            to_name: o.to,
            to_email: o.ask?.email ?? null,
            message: o.note,
            asked_at: o.ask ? o.at : null,
            asks: o.ask ? 1 : 0,
            give_up_at: o.ask?.giveUpAt ?? null,
            answered_at: o.ask ? null : o.at,
            answered_by: o.ask ? null : "giver",
          })
          .execute();
      }),

    askAgain: (orderId, { email, at }) =>
      asSystem(trx, async () => {
        const { asks } = await trx
          .updateTable("gift")
          .set((e) => ({
            to_email: email,
            asked_at: at,
            asks: e("asks", "+", 1),
            bounced_at: null,
            // Somebody else reads it now, and has not been reminded of anything.
            asked_again_at: sql<Date | null>`case when lower(to_email) = ${email} then asked_again_at end`,
          }))
          .where("order_id", "=", orderId)
          .returning("asks")
          .executeTakeFirstOrThrow();
        return asks;
      }),

    remindedAt: (orderId, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("gift").set({ asked_again_at: at }).where("order_id", "=", orderId).execute();
      }),

    answered: (orderId, { by, to, at }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("gift")
          .set({ answered_by: by, answered_at: at, to_name: to })
          .where("order_id", "=", orderId)
          .execute();
      }),

    cameBack: (orderId, { email, at }) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("gift")
          .set({ bounced_at: at })
          .where("order_id", "=", orderId)
          .where("to_email", "=", email)
          .where("answered_at", "is", null)
          .where("bounced_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    overdue: (now) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("gift as g")
          .innerJoin("orders as o", "o.id", "g.order_id")
          .select("o.id")
          .where("g.answered_at", "is", null)
          .where("g.give_up_at", "<=", now)
          .where("o.waits_for_address", "=", true)
          .where("o.status", "=", "placed")
          .execute();
        return rows.map((r) => r.id);
      }),
  };
}
