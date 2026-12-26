import type { Guests } from "@hereabouts/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";

/** Only for `hb_system`. */
export function guestStore(trx: Scoped): Guests {
  const endLinks = (checkoutId: string, at: Date) =>
    trx
      .updateTable("order_access_token")
      .set({ expires_at: at })
      .where("checkout_id", "=", checkoutId)
      .where("expires_at", ">", at)
      .execute();
  return {
    async hasOrders(email) {
      const row = await trx
        .selectFrom("checkout as c")
        .leftJoin("auth_user as u", "u.id", "c.user_id")
        .select("c.id")
        .where("c.status", "=", "paid")
        .where((e) => e.or([e("c.guest_email", "=", email), e("u.email", "=", email)]))
        .limit(1)
        .executeTakeFirst();
      return row !== undefined;
    },

    async paid(checkoutId) {
      const c = await trx
        .selectFrom("checkout")
        .select(["user_id", "guest_email", "paid_at"])
        .where("id", "=", checkoutId)
        .where("status", "=", "paid")
        .forNoKeyUpdate()
        .executeTakeFirst();
      if (!c) return null;
      const sent = await trx
        .selectFrom("message_sent")
        .select((e) => e.fn.countAll<number>().as("n"))
        .where("dedupe_key", "like", `receipt:${checkoutId}:%`)
        .executeTakeFirstOrThrow();
      const waiting = await trx
        .selectFrom("outbox")
        .select((e) => e.fn.countAll<number>().as("n"))
        .where("delivered_at", "is", null)
        .where(sql<boolean>`payload #>> '{about,checkoutId}' = ${checkoutId}`)
        .where(sql<boolean>`payload ->> 'email' = 'receipt'`)
        .executeTakeFirstOrThrow();
      return {
        userId: c.user_id,
        email: c.guest_email,
        paidAt: c.paid_at,
        receipts: Number(sent.n) + Number(waiting.n),
      };
    },

    async changeEmail(checkoutId, email, at) {
      await endLinks(checkoutId, at);
      const before = await trx
        .selectFrom("checkout")
        .select("guest_email")
        .where("id", "=", checkoutId)
        .executeTakeFirst();
      await trx
        .updateTable("checkout")
        .set({ guest_email: email })
        .where("id", "=", checkoutId)
        .where("user_id", "is", null)
        .execute();
      await trx
        .updateTable("promo_redemption")
        .set({ email })
        .where("user_id", "is", null)
        .where("order_id", "in", (q) =>
          q.selectFrom("orders").select("id").where("checkout_id", "=", checkoutId),
        )
        .execute();
      if (before?.guest_email) {
        await sql`
          update customer_roastery_link l set email = ${email}
          from orders o
          where o.checkout_id = ${checkoutId} and l.roastery_id = o.roastery_id and l.user_id is null
            and l.email = ${before.guest_email}
            and not exists (select 1 from customer_roastery_link x where x.roastery_id = l.roastery_id
                            and x.user_id is null and x.email = ${email})`.execute(trx);
      }
    },

    async openLink(tokenHash, at) {
      const link = await trx
        .selectFrom("order_access_token")
        .select(["id", "checkout_id"])
        .where("token_hash", "=", tokenHash)
        .where("expires_at", ">", at)
        .executeTakeFirst();
      if (!link) return null;
      await trx
        .updateTable("order_access_token")
        .set({ used_at: at })
        .where("id", "=", link.id)
        .where("used_at", "is", null)
        .execute();
      const orders = await trx
        .selectFrom("orders")
        .select("number")
        .where("checkout_id", "=", link.checkout_id)
        .where("status", "!=", "draft")
        .orderBy("number")
        .execute();
      return { checkoutId: link.checkout_id, numbers: orders.map((o) => o.number) };
    },

    async forgetEmail(checkoutId, at) {
      await endLinks(checkoutId, at);
      await trx
        .updateTable("checkout")
        .set({ guest_email: null, forgotten_at: at })
        .where("id", "=", checkoutId)
        .where("user_id", "is", null)
        .execute();
    },

    async bringInto(userId, email, at) {
      const mine = await trx
        .updateTable("checkout")
        .set({ user_id: userId, guest_email: null })
        .where("guest_email", "=", email)
        .where("user_id", "is", null)
        .returning("id")
        .execute();
      const ids = mine.map((c) => c.id);
      if (ids.length > 0) {
        await trx.updateTable("orders").set({ user_id: userId }).where("checkout_id", "in", ids).execute();
        await trx
          .updateTable("promo_redemption")
          .set({ user_id: userId })
          .where("user_id", "is", null)
          .where("order_id", "in", (q) => q.selectFrom("orders").select("id").where("checkout_id", "in", ids))
          .execute();
        await sql`
          insert into roastery_follow (user_id, roastery_id, created_at)
          select distinct ${userId}, o.roastery_id, ${at}::timestamptz from orders o
            join checkout c on c.id = o.checkout_id
          where o.checkout_id = any (${ids}) and c.status = 'paid'
          on conflict do nothing`.execute(trx);
      }
      // Who brought this customer is known by the address too. If the account knows it already, that counts.
      await sql`
        update customer_roastery_link l set user_id = ${userId}
        where l.user_id is null and l.email = ${email}
          and not exists (select 1 from customer_roastery_link x
                          where x.roastery_id = l.roastery_id and x.user_id = ${userId})`.execute(trx);
      await sql`
        insert into roastery_follow (user_id, roastery_id, created_at)
        select ${userId}, f.roastery_id, f.created_at from email_follow f where f.email = ${email}
        on conflict do nothing`.execute(trx);
      await trx.deleteFrom("email_follow").where("email", "=", email).execute();
      await trx
        .updateTable("account_deletion")
        .set({ done_at: at, user_id: null, email: null })
        .where("email", "=", email)
        .where("done_at", "is", null)
        .execute();
    },
  };
}
