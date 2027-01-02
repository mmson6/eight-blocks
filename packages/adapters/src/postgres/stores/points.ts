import { cents, NotFound, type OurPoints, type PointsBook, type PointsPolicy } from "@eightblocks/core";
import type { Selectable } from "kysely";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { PointsPolicyTable } from "../schema";

const policyOf = (row: Selectable<PointsPolicyTable>): PointsPolicy => ({
  perDollar: row.points_per_dollar_spent,
  forADollar: row.points_per_dollar_redeemed,
  months: row.expiry_months,
  alsoWithoutFee: row.earn_on_zero_fee_orders,
  alsoWithDiscount: row.earn_on_discounted_orders,
  forAFriend: row.for_a_friend,
});

/** What each person has: `points_ledger` only grows, and the balance is its sum. */
export function pointsStore(trx: Scoped): PointsBook {
  return {
    policy: (at) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("points_policy")
          .selectAll()
          .where("effective_from", "<=", at)
          .orderBy("effective_from", "desc")
          .limit(1)
          .executeTakeFirst();
        // Before the first day of all: the first rule there is.
        const first =
          row ??
          (await trx
            .selectFrom("points_policy")
            .selectAll()
            .orderBy("effective_from")
            .limit(1)
            .executeTakeFirst());
        if (!first) throw new NotFound("points_policy");
        return policyOf(first);
      }),

    lock: async (userId) => {
      // The same lock as in the trigger `points_are_there`.
      await sql`select pg_advisory_xact_lock(hashtextextended('points ' || ${userId}::text, 0))`.execute(trx);
    },

    free: (userId, withoutCheckout) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ free: number }>`
          select (coalesce((select sum(l.delta) from points_ledger l where l.user_id = ${userId}), 0)
                  - coalesce((select sum(c.points_held) from checkout c
                              where c.user_id = ${userId} and c.status = 'open' and c.points_held > 0
                                and c.id is distinct from ${withoutCheckout ?? null}::uuid), 0))::int as free`.execute(
          trx,
        );
        return rows[0]?.free ?? 0;
      }),

    hold: async (checkoutId, points) => {
      await trx.updateTable("checkout").set({ points_held: points }).where("id", "=", checkoutId).execute();
    },

    add: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("points_ledger")
          .values({
            user_id: o.userId,
            delta: o.points,
            reason: o.because,
            order_id: o.orderId ?? null,
            note: o.note ?? null,
            created_at: o.at,
          })
          .execute();
      }),

    haveArrived: (orderId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("orders")
          .select("points_arrived_at")
          .where("id", "=", orderId)
          .executeTakeFirst();
        return Boolean(row?.points_arrived_at);
      }),

    arrived: (orderId, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("orders").set({ points_arrived_at: at }).where("id", "=", orderId).execute();
      }),

    toCome: (hadBefore) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{
          id: string;
          user_id: string;
          points_earned: number;
          subtotal_cents: number;
          refunded: number;
        }>`
          select o.id, o.user_id, o.points_earned, o.subtotal_cents,
                 coalesce((select sum(r.coffee_cents) from refund r
                           where r.order_id = o.id and r.reason <> 'discount'), 0) as refunded
          from orders o
          where o.status = 'fulfilled' and o.points_earned > 0 and o.points_arrived_at is null and not o.is_test
            and (o.fulfilled_at <= ${hadBefore}
                 -- Its bag never left the shop, and another one came for it. Then that one is what they have.
                 or (o.fulfilled_at is null and not exists (
                       select 1 from orders n where n.replaces_order_id = o.id
                         and (n.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped')
                              or n.fulfilled_at > ${hadBefore}))))
            and exists (select 1 from auth_user u where u.id = o.user_id)
          order by coalesce(o.fulfilled_at, o.placed_at) limit 500`.execute(trx);
        return rows.map((r) => ({
          orderId: r.id,
          userId: r.user_id,
          points: r.points_earned,
          coffee: cents(r.subtotal_cents),
          refunded: cents(r.refunded),
        }));
      }),

    sleeping: (since, userId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ user_id: string; points: number; last: Date }>`
          select h.user_id, h.points, greatest(h.last_points, o.last_order) as last
          from (select l.user_id, sum(l.delta) as points,
                       max(l.created_at) filter (where l.reason in ('earn', 'adjust', 'invite', 'invited')) as last_points
                from points_ledger l where (${userId ?? null}::text is null or l.user_id = ${userId ?? null})
                group by l.user_id having sum(l.delta) > 0) h
          left join lateral (select max(o.placed_at) as last_order from orders o
                             where o.user_id = h.user_id and not o.is_test and o.placed_at is not null
                               and o.status not in ('draft', 'cancelled')) o on true
          where greatest(h.last_points, o.last_order) < ${since}`.execute(trx);
        return rows.map((r) => ({ userId: r.user_id, points: r.points, last: r.last }));
      }),

    everybodys: () =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ all: number }>`
          select coalesce(sum(delta), 0) as all from points_ledger`.execute(trx);
        return rows[0]?.all ?? 0;
      }),
  };
}

/** The rules for points with their first days (Web 10.14). */
export function ourPointsStore(trx: Scoped): OurPoints {
  return {
    versions: (now) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("points_policy")
          .selectAll()
          .orderBy("effective_from")
          .forNoKeyUpdate()
          .execute();
        const current = rows.filter((r) => r.effective_from <= now).at(-1) ?? rows[0];
        const coming = rows.filter((r) => r.effective_from > now && r !== current);
        return (current ? [current, ...coming] : []).map((r) => ({
          ...policyOf(r),
          id: r.id,
          startsAt: r.effective_from,
        }));
      }),

    add: (o) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("points_policy")
          .values({
            points_per_dollar_spent: o.perDollar,
            points_per_dollar_redeemed: o.forADollar,
            expiry_months: o.months,
            earn_on_zero_fee_orders: o.alsoWithoutFee,
            earn_on_discounted_orders: o.alsoWithDiscount,
            for_a_friend: o.forAFriend,
            effective_from: o.startsAt,
            decided_by: o.by,
            decided_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),

    remove: (id) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("points_policy").where("id", "=", id).execute();
      }),

    tellWhoHasSome: (email, what, at) =>
      asSystem(trx, async () => {
        const done = await sql`
          insert into outbox (kind, payload, available_at)
          select 'email', jsonb_build_object('email', ${email}::text, 'about',
                   jsonb_build_object('userId', h.user_id, 'startsOn', ${what.startsOn}::text, 'announced', ${what.id}::text)), ${at}
          from (select user_id from points_ledger group by user_id having sum(delta) > 0) h
          join auth_user u on u.id = h.user_id`.execute(trx);
        return Number(done.numAffectedRows ?? 0);
      }),
  };
}
