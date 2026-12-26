import { sql } from "kysely";
import type { Scoped } from "../actor";

/**
 * Orders lose everything that says whose they were. Amounts, coffees and days stay, because the books and the tax office
 * need them, and of an address the state and the ZIP (docs/JOBS_AND_MESSAGES.md, part 5). Only for `hb_system`.
 */
export async function forgetCheckouts(trx: Scoped, ids: readonly string[], at: Date): Promise<void> {
  if (ids.length === 0) return;
  const mine = trx
    .selectFrom("orders")
    .select("id")
    .where("checkout_id", "in", [...ids]);
  const orders = (await mine.execute()).map((o) => o.id);
  await trx
    .deleteFrom("order_access_token")
    .where("checkout_id", "in", [...ids])
    .execute();
  // The orders follow by themselves (`checkout_propagate_user_id`).
  await trx
    .updateTable("checkout")
    .set({
      user_id: null,
      guest_email: null,
      wish: null,
      card_fingerprint: null,
      card_brand: null,
      card_last4: null,
      forgotten_at: at,
    })
    .where("id", "in", [...ids])
    .execute();
  if (orders.length === 0) return;
  const place = (column: string) =>
    sql<never>`case when ${sql.ref(column)} is null then null
      else jsonb_build_object('region', ${sql.ref(column)} ->> 'region',
                              'postalCode', ${sql.ref(column)} ->> 'postalCode') end`;
  await trx
    .updateTable("orders")
    .set({ pickup_name: null, shipping_address_hash: null, ship_to: place("ship_to") })
    .where("id", "in", orders)
    .execute();
  await trx
    .updateTable("postage_payment")
    .set({ ship_to: place("ship_to") })
    .where("order_id", "in", orders)
    .execute();
  await trx
    .updateTable("gift")
    .set({ from_name: "", to_name: "", to_email: null, message: null, asked_at: null, give_up_at: null })
    .where("order_id", "in", orders)
    .execute();
  await trx
    .updateTable("problem_report")
    .set({ reported_by: null, call_phone: null })
    .where("order_id", "in", orders)
    .execute();
  await trx
    .updateTable("promo_redemption")
    .set({ user_id: null, email: null })
    .where("order_id", "in", orders)
    .execute();
  await trx
    .updateTable("order_event")
    .set({ actor_user_id: null })
    .where("order_id", "in", orders)
    .where("actor_kind", "=", "customer")
    .execute();
  await trx
    .updateTable("taste_answer")
    .set({ user_id: null, note: null })
    .where("order_item_id", "in", (q) =>
      q.selectFrom("order_item").select("id").where("order_id", "in", orders),
    )
    .execute();
  await trx.updateTable("message_sent").set({ recipient: "" }).where("order_id", "in", orders).execute();
}
