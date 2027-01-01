import { sql } from "kysely";
import type { Scoped } from "../actor";
import { dropLonely } from "../customer";

/**
 * Orders lose everything that says whose they were. Amounts, coffees and days stay, because the books and the tax office
 * need them, and of an address the state and the ZIP (docs/JOBS_AND_MESSAGES.md, part 5). Only for `eb_system`.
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
  // The orders follow by themselves (`checkout_propagate_whose`).
  const theirs = await trx
    .selectFrom("checkout")
    .select("customer_id")
    .distinct()
    .where("id", "in", [...ids])
    .where("customer_id", "is not", null)
    .$narrowType<{ customer_id: string }>()
    .execute();
  await trx
    .updateTable("checkout")
    .set({
      user_id: null,
      customer_id: null,
      wish: null,
      card_fingerprint: null,
      card_brand: null,
      card_last4: null,
      // Only an account has points. What it paid with them stays at the order.
      points_held: 0,
      forgotten_at: at,
    })
    .where("id", "in", [...ids])
    .execute();
  await dropLonely(
    trx,
    theirs.map((t) => t.customer_id),
  );
  if (orders.length === 0) return;
  // What they wrote about it, too.
  await trx.deleteFrom("support_thread").where("order_id", "in", orders).execute();
  const place = (column: string) =>
    sql<never>`case when ${sql.ref(column)} is null then null
      else jsonb_build_object('region', ${sql.ref(column)} ->> 'region',
                              'postalCode', ${sql.ref(column)} ->> 'postalCode') end`;
  await trx
    .updateTable("orders")
    .set({ pickup_name: null, shipping_address_hash: null, ship_to: place("ship_to") })
    .where("id", "in", orders)
    .execute();
  // The bank has decided (`isNotOver` waits for it). What we wrote to it is not needed anymore, and names them.
  await trx
    .updateTable("bank_dispute")
    .set({ evidence: "{}" })
    .where("checkout_id", "in", [...ids])
    .execute();
  await trx
    .updateTable("postage_payment")
    .set({ ship_to: place("ship_to") })
    .where("order_id", "in", orders)
    .execute();
  // Behind this address lies the label itself, with their name and their street on it.
  await trx.updateTable("shipment").set({ label_url: null }).where("order_id", "in", orders).execute();
  // Where a box that came back should go the second time.
  await trx
    .updateTable("order_choice")
    .set({ options: sql`options #- '{offers,shipTo}'` })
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
  await trx.updateTable("message_sent").set({ recipient: null }).where("order_id", "in", orders).execute();
}

/** What else we wrote to somebody. News about orders that still go on keep the address, because the order does, too. */
export async function forgetMails(trx: Scoped, email: string, keepAbout: readonly string[]): Promise<void> {
  await trx
    .updateTable("message_sent")
    .set({ recipient: null })
    .where(sql<string>`lower(recipient)`, "=", email.toLowerCase())
    .where((e) =>
      keepAbout.length === 0
        ? e.lit(true)
        : e.or([
            e("order_id", "is", null),
            e(
              "order_id",
              "not in",
              e
                .selectFrom("orders")
                .select("orders.id")
                .where("orders.checkout_id", "in", [...keepAbout]),
            ),
          ]),
    )
    .execute();
}
