import { type MenuShop, type OrderToScore, plainDate, type Standings } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShops } from "../menu";
import { asSystem } from "../roles";

/** How a shop keeps its promises: everything that its scorecard counts (Web 13.3). */
export function standingStore(trx: Scoped, now: () => Date): Standings {
  const rowsOf = <T>(query: ReturnType<typeof sql<T>>): Promise<T[]> =>
    asSystem(trx, async () => (await query.execute(trx)).rows);

  return {
    shops: async () => {
      const rows = await rowsOf(sql<{ id: string }>`
        select id from roastery where status in ('active', 'paused') order by created_at`);
      return rows.map((r) => r.id);
    },

    shop: (id, since) =>
      asSystem(trx, async (): Promise<MenuShop | null> => {
        const shop = (await loadShops(trx, now(), [id])).get(id);
        if (!shop) return null;
        const { rows } = await sql<{ day: string }>`
          select d::date::text as day from closure c
          cross join lateral generate_series(greatest(c.starts_on, ${since}::date), c.ends_on, interval '1 day') d
          where c.roastery_id = ${id} and c.ends_on >= ${since}::date
          order by 1 limit 400`.execute(trx);
        return { ...shop, daysOff: rows.map((r) => plainDate(r.day)) };
      }),

    openedIn: async (marketId, at) => {
      const [row] = await rowsOf(sql<{ n: number }>`
        select count(distinct a.roastery_id)::int as n
        from roastery_fee_assignment a join roastery r on r.id = a.roastery_id
        where r.market_id = ${marketId} and a.starts_at <= ${at}`);
      return row?.n ?? 0;
    },

    orders: (shopId, since) =>
      rowsOf(sql<OrderToScore>`
        with o as (
          select o.number, o.fulfillment, o.placed_at, r.pickup_from, r.boxes_leave_at, o.leaves_on,
            case when o.fulfillment = 'pickup' then coalesce(o.ready_at, o.fulfilled_at)
                 else coalesce((select min(s.first_scan_at) from shipment s where s.order_id = o.id), o.fulfilled_at)
            end as done_at,
            o.status in ('cancelled', 'refunded') as is_over,
            coalesce((select f.reason from refund f where f.order_id = o.id order by f.created_at desc limit 1),
              'cancelled') as because,
            (select c.kind from order_choice c where c.order_id = o.id and c.chosen = 'refund'
             order by c.chosen_at desc limit 1) as after
          from orders o left join roast r on r.id = o.roast_id
          where o.roastery_id = ${shopId} and o.status <> 'draft' and not o.is_test
            and o.replaces_order_id is null and o.placed_at > ${since}
        )
        select number, fulfillment, placed_at as "placedAt", pickup_from as "pickupFrom",
          boxes_leave_at as "boxesLeaveAt", leaves_on as "leavesOn", done_at as "doneAt",
          -- The day was moved and the customer took the money, or the shop could not make it. Money back because it was not
          -- ready on its day is something else: that one is late.
          is_over and done_at is null and (because in ('cannot_make', 'batch_stopped')
            or (because = 'moved' and after is distinct from 'not_ready')) as "cancelledByShop"
        from o
        where not (is_over and because in ('cancelled', 'became_pickup', 'gift_unanswered', 'dispute'))
        order by placed_at`),

    mistakes: (shopId, since) =>
      rowsOf(sql`
        select o.number, x.reason as kind, x.created_at as at
        from problem_report x join orders o on o.id = x.order_id
        where o.roastery_id = ${shopId} and x.cost_on = 'roastery' and x.status = 'approved'
          and x.shop_was_right is not true and x.reason <> 'not_my_taste' and not o.is_test
          and x.created_at > ${since}
        order by x.created_at`),

    questions: (shopId, since) =>
      rowsOf(sql`
        select o.number, q.asked_at as "askedAt", q.answer_by as "answerBy",
          case when q.answer = 'no_answer' then null else q.answered_at end as "answeredAt"
        from shop_question q
        join problem_report x on x.id = q.problem_report_id
        join orders o on o.id = x.order_id
        where q.roastery_id = ${shopId} and not o.is_test and q.asked_at > ${since}
        order by q.asked_at`),

    saved: (shopId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("shop_standing")
          .select(["standing", "since", "stands"])
          .where("roastery_id", "=", shopId)
          .executeTakeFirst();
        return row ?? null;
      }),

    save: (shopId, s) =>
      asSystem(trx, async () => {
        const row = { standing: s.standing, since: s.since, stands: s.stands, counted_on: s.countedOn };
        await trx
          .insertInto("shop_standing")
          .values({ roastery_id: shopId, ...row })
          .onConflict((c) => c.column("roastery_id").doUpdateSet(row))
          .execute();
      }),

    excused: (marketId) =>
      asSystem(trx, () =>
        trx
          .selectFrom("excused_day")
          .select(["day", "why"])
          .where("market_id", "=", marketId)
          .orderBy("day", "desc")
          .execute(),
      ),
    excuse: (marketId, d) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("excused_day")
          .values({ market_id: marketId, day: d.day, why: d.why, added_by: d.by, added_at: d.at })
          .onConflict((c) => c.columns(["market_id", "day"]).doUpdateSet({ why: d.why, added_by: d.by }))
          .execute();
      }),
    countAgain: (marketId, day) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("excused_day")
          .where("market_id", "=", marketId)
          .where("day", "=", day)
          .execute();
      }),
  };
}
