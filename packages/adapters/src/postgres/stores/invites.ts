import type { Invites } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

/** An order that somebody has had or still gets. What we sent back before they had it is no coffee they know us by. */
const REAL = sql`(o.status not in ('draft', 'cancelled') and not o.is_test
  and not (o.status = 'refunded' and o.fulfilled_at is null))`;

/** Who sent whom (Web 12.10). Only the server reads it: the one who sent a link never learns who came. */
export function inviteStore(trx: Scoped): Invites {
  return {
    sender: (word) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("invite_code as i")
          .innerJoin("auth_user as u", "u.id", "i.user_id")
          .select(["u.id", "u.email", "u.name"])
          .where("i.code", "=", word)
          .where((e) =>
            e.not(
              e.exists(
                e
                  .selectFrom("account_stop as s")
                  .select("s.id")
                  .whereRef("s.user_id", "=", "u.id")
                  .where("s.lifted_at", "is", null),
              ),
            ),
          )
          .executeTakeFirst();
        return row
          ? { userId: row.id, email: row.email, firstName: row.name.trim().split(/\s+/)[0] ?? "" }
          : null;
      }),

    wordOf: (userId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("invite_code")
          .select("code")
          .where("user_id", "=", userId)
          .executeTakeFirst();
        return row?.code ?? null;
      }),

    taken: (like) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("invite_code")
          .select("code")
          .where("code", "like", `${like}%`)
          .execute();
        return rows.map((r) => r.code);
      }),

    take: (userId, word, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .insertInto("invite_code")
          .values({ code: word, user_id: userId, created_at: at })
          .onConflict((c) => c.doNothing())
          .executeTakeFirst();
        return done.numInsertedOrUpdatedRows === 1n;
      }),

    knowsUs: (checkoutId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ known: boolean }>`
          select exists (
            select 1 from checkout me
            join checkout c on c.id <> me.id
            join orders o on o.checkout_id = c.id
            where me.id = ${checkoutId} and ${REAL}
              and (c.user_id = me.user_id
                   or lower(c.guest_email::text) = lower(coalesce(me.guest_email::text,
                        (select u.email from auth_user u where u.id = me.user_id)))
                   or c.card_fingerprint = me.card_fingerprint
                   or o.shipping_address_hash in
                        (select x.shipping_address_hash from orders x where x.checkout_id = me.id))
          ) as known`.execute(trx);
        return rows[0]?.known ?? false;
      }),

    hasBought: ({ userId, email }) =>
      asSystem(trx, async () => {
        if (!userId && !email) return false;
        const { rows } = await sql<{ known: boolean }>`
          select exists (
            select 1 from checkout c join orders o on o.checkout_id = c.id
            where ${REAL} and (c.user_id = ${userId}::text or c.guest_email = ${email}::citext)
          ) as known`.execute(trx);
        return rows[0]?.known ?? false;
      }),

    brought: (word, since) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("invite_use")
          .select((e) => e.fn.countAll<number>().as("n"))
          .where("code", "=", word)
          .where("made_at", ">", since)
          .executeTakeFirstOrThrow();
        return Number(row.n);
      }),

    keep: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("invite_use")
          .values({
            checkout_id: o.checkoutId,
            code: o.word,
            for_friend: o.forFriend,
            for_sender: o.forSender,
            made_at: o.at,
          })
          .onConflict((c) => c.doNothing())
          .execute();
      }),

    result: (userId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ joined: number; waiting: number; points: number }>`
          select count(*)::int as joined, count(*) filter (where i.sender_got_at is null)::int as waiting,
                 coalesce((select sum(l.delta) from points_ledger l
                           where l.user_id = ${userId} and l.reason = 'invite'), 0)::int as points
          from invite_use i join invite_code c on c.code = i.code where c.user_id = ${userId}`.execute(trx);
        return rows[0] ?? { joined: 0, waiting: 0, points: 0 };
      }),

    toCome: (hadBefore, paidAfter) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          select i.checkout_id as id from invite_use i join checkout c on c.id = i.checkout_id
          where i.made_at > ${paidAfter}
            and (i.sender_got_at is null or (i.friend_got_at is null and c.user_id is not null))
            and exists (select 1 from orders o where o.checkout_id = i.checkout_id and o.status = 'fulfilled'
                        and o.fulfilled_at <= ${hadBefore})
          order by i.made_at limit 200`.execute(trx);
        return rows.map((r) => r.id);
      }),

    get: (checkoutId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("invite_use as i")
          .innerJoin("checkout as c", "c.id", "i.checkout_id")
          .leftJoin("invite_code as w", "w.code", "i.code")
          .select([
            "i.for_friend",
            "i.for_sender",
            "i.friend_got_at",
            "i.sender_got_at",
            "c.user_id as friend",
            "w.user_id as sender",
          ])
          .where("i.checkout_id", "=", checkoutId)
          .forNoKeyUpdate("i")
          .executeTakeFirst();
        return row
          ? {
              checkoutId,
              sender: row.sender,
              friend: row.friend,
              forFriend: row.for_friend,
              forSender: row.for_sender,
              friendHas: row.friend_got_at !== null,
              senderHas: row.sender_got_at !== null,
            }
          : null;
      }),

    has: (checkoutId, who, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("invite_use")
          .set(who === "friend" ? { friend_got_at: at } : { sender_got_at: at })
          .where("checkout_id", "=", checkoutId)
          .execute();
      }),

    dropDead: () =>
      asSystem(trx, async () => {
        const done = await sql`
          delete from invite_use i where i.sender_got_at is null and i.friend_got_at is null
            and not exists (select 1 from orders o where o.checkout_id = i.checkout_id and ${REAL})`.execute(
          trx,
        );
        return Number(done.numAffectedRows ?? 0);
      }),
  };
}
