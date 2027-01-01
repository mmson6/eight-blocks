import type { Guests } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { customerAt, customerOf, dropLonely, knownCustomer } from "../customer";

interface Guest {
  readonly id: string;
  readonly email: string;
}

/** Only for `eb_system`. */
export function guestStore(trx: Scoped): Guests {
  const endLinks = (checkoutId: string, at: Date) =>
    trx
      .updateTable("order_access_token")
      .set({ expires_at: at })
      .where("checkout_id", "=", checkoutId)
      .where("expires_at", ">", at)
      .execute();
  /**
   * The address was typed wrong, or a stranger says it is theirs. Then this payment says nothing about them: their first order is still to
   * come, no shop knows them by it, and nobody reads that we wrote to them. What a shop itself has typed about its customers stays.
   */
  const unlink = async (checkoutId: string, { id, email }: Guest): Promise<void> => {
    const bought = trx.selectFrom("orders").select("id").where("checkout_id", "=", checkoutId);
    await trx
      .updateTable("promo_redemption")
      .set({ email: null })
      .where("user_id", "is", null)
      .where("email", "=", email)
      .where("order_id", "in", bought)
      .execute();
    await sql`
      delete from customer_roastery_link l using orders o
      where o.checkout_id = ${checkoutId} and l.roastery_id = o.roastery_id
        and l.customer_id = ${id} and l.source <> 'roastery_list'
        and not exists (select 1 from orders x where x.roastery_id = l.roastery_id and x.customer_id = l.customer_id
                        and x.checkout_id <> o.checkout_id and x.status <> 'draft')`.execute(trx);
    await trx
      .updateTable("message_sent")
      .set({ recipient: null })
      .where(sql<string>`lower(recipient)`, "=", email.toLowerCase())
      .where((e) => e.or([e("dedupe_key", "like", `receipt:${checkoutId}:%`), e("order_id", "in", bought)]))
      .execute();
  };
  const guestOf = (checkoutId: string): Promise<Guest | undefined> =>
    trx
      .selectFrom("checkout as c")
      .innerJoin("customer as k", "k.id", "c.customer_id")
      .select(["k.id", "k.email"])
      .where("c.id", "=", checkoutId)
      .where("c.user_id", "is", null)
      .executeTakeFirst();
  return {
    async hasOrders(email) {
      const row = await trx
        .selectFrom("checkout")
        .select("id")
        .where("status", "=", "paid")
        .where("customer_id", "=", knownCustomer({ userId: null, email }))
        .limit(1)
        .executeTakeFirst();
      return row !== undefined;
    },

    async paid(checkoutId) {
      const c = await trx
        .selectFrom("checkout as c")
        .leftJoin("customer as k", "k.id", "c.customer_id")
        .select(["c.user_id", "k.email", "c.paid_at"])
        .where("c.id", "=", checkoutId)
        .where("c.status", "=", "paid")
        .forNoKeyUpdate("c")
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
        email: c.email,
        paidAt: c.paid_at,
        receipts: Number(sent.n) + Number(waiting.n),
      };
    },

    async changeEmail(checkoutId, email, at) {
      await endLinks(checkoutId, at);
      const before = await guestOf(checkoutId);
      await trx
        .updateTable("checkout")
        .set({ customer_id: customerAt(email) })
        .where("id", "=", checkoutId)
        .where("user_id", "is", null)
        .execute();
      // The right address may have had its discount at this shop before. Then this one counts for nobody.
      await sql`
        update promo_redemption p set email = case when p.given_back_at is null and exists (
            select 1 from promo_redemption x where x.roastery_id = p.roastery_id and x.email = ${email}
              and x.given_back_at is null and x.id <> p.id) then null else ${email} end
        where p.user_id is null and p.order_id in (select o.id from orders o where o.checkout_id = ${checkoutId})
      `.execute(trx);
      if (before) {
        await sql`
          insert into customer_roastery_link (roastery_id, customer_id, source, first_touch_at, locked_at)
          select l.roastery_id, o.customer_id, l.source, l.first_touch_at, l.locked_at
          from orders o join customer_roastery_link l on l.roastery_id = o.roastery_id and l.customer_id = ${before.id}
          where o.checkout_id = ${checkoutId} and l.source <> 'roastery_list'
          on conflict do nothing`.execute(trx);
        await unlink(checkoutId, before);
        await dropLonely(trx, [before.id]);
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
      const guest = await guestOf(checkoutId);
      if (guest) await unlink(checkoutId, guest);
      await trx
        .updateTable("checkout")
        .set({ customer_id: null, forgotten_at: at })
        .where("id", "=", checkoutId)
        .where("user_id", "is", null)
        .execute();
      if (guest) await dropLonely(trx, [guest.id]);
    },

    async bringInto(userId, email, at) {
      const mine = await trx
        .updateTable("checkout")
        .set({ user_id: userId })
        .where("customer_id", "=", customerOf(userId))
        .where("user_id", "is", null)
        .returning("id")
        .execute();
      const ids = mine.map((c) => c.id);
      if (ids.length > 0) {
        // An account has the discount of a shop once. Who had it with two addresses keeps both orders, and one of them says so.
        await sql`
          with theirs as (
            select p.id, p.roastery_id, p.created_at, p.given_back_at from promo_redemption p
              join orders o on o.id = p.order_id
            where p.user_id is null and o.checkout_id = any (${ids}))
          update promo_redemption p set user_id = ${userId}
          where p.id in (select t.id from theirs t where t.given_back_at is not null)
             or p.id in (
               select distinct on (t.roastery_id) t.id from theirs t
               where t.given_back_at is null and not exists (
                 select 1 from promo_redemption x where x.roastery_id = t.roastery_id and x.user_id = ${userId}
                   and x.given_back_at is null)
               order by t.roastery_id, t.created_at)`.execute(trx);
        await sql`
          insert into roastery_follow (customer_id, roastery_id, created_at)
          select distinct o.customer_id, o.roastery_id, ${at}::timestamptz from orders o
            join checkout c on c.id = o.checkout_id
          where o.checkout_id = any (${ids}) and c.status = 'paid'
          on conflict do nothing`.execute(trx);
      }
      await sql`
        insert into roastery_follow (customer_id, roastery_id, created_at)
        select f.customer_id, f.roastery_id, f.created_at from email_follow f where f.customer_id = ${customerOf(userId)}
        on conflict do nothing`.execute(trx);
      await trx.deleteFrom("email_follow").where("customer_id", "=", customerOf(userId)).execute();
      await trx
        .updateTable("account_deletion")
        .set({ done_at: at, user_id: null, email: null })
        .where("email", "=", email)
        .where("done_at", "is", null)
        .execute();
    },
  };
}
