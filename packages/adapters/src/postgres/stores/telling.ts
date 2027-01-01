import {
  PHONE_TOPICS,
  type PhoneTopic,
  type PlainDate,
  type Question,
  type Telling,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShelves } from "../home-shelf";
import { loadMenu } from "../menu";
import { SOMETHING_IS_OPEN } from "../open-matters";
import { asSystem } from "../roles";

/**
 * Orders that somebody paid for, with the address of whoever paid. An account and a guest with the same address are one
 * person here, as they are in a mailbox.
 */
const BOUGHT = sql`(
  select o.id, o.roastery_id, o.status, o.is_test, o.fulfilled_at, o.replaces_order_id,
         o.replaces_report_id, o.is_gift, o.customer_id, lower(k.email::text) as email
  from orders o
  left join customer k on k.id = o.customer_id
  where o.status not in ('draft', 'cancelled')
)`;

/** What somebody (`u`) switched on for their phone. */
const ON_PHONE = sql<string[]>`array(select m.topic from message_preference m
  where m.user_id = u.id and m.channel = 'push' and m.enabled)`;
const topicsOf = (all: readonly string[]): PhoneTopic[] => PHONE_TOPICS.filter((t) => all.includes(t));

export function tellingStore(trx: Scoped, now: () => Date): Telling {
  const rowsOf = <T>(query: ReturnType<typeof sql<T>>): Promise<T[]> =>
    asSystem(trx, async () => (await query.execute(trx)).rows);

  return {
    markets: () =>
      rowsOf(sql<{ id: string; timeZone: string }>`
        select id, timezone as "timeZone" from market where status = 'live' order by created_at`),

    menu: (marketId) => asSystem(trx, () => loadMenu(trx, now(), { marketId })),

    roastDays: async (marketId) => {
      const rows = await rowsOf(sql<{ id: string; days: number }>`
        select s.roastery_id as id, count(distinct s.weekday)::int as days
        from roast_schedule s join roastery r on r.id = s.roastery_id
        where r.market_id = ${marketId}
        group by 1`);
      return new Map(rows.map((r) => [r.id, r.days]));
    },

    followers: (marketId, shopId) =>
      rowsOf(sql`
        with f as (
          select x.customer_id, x.roastery_id, x.created_at, x.roast_days, x.new_coffee from roastery_follow x
          union all
          -- Without an account it was "Hear before each roast" and nothing else (Web 1.12).
          select e.customer_id, e.roastery_id, e.created_at, true, false from email_follow e
          where not exists (select 1 from roastery_follow x
                            where x.customer_id = e.customer_id and x.roastery_id = e.roastery_id)
        )
        select lower(k.email::text) as email, f.roastery_id as "shopId", f.created_at as since,
          f.roast_days as "roastDays", f.new_coffee as "newCoffee",
          array(select distinct v.product_id from ${BOUGHT} b
                join order_item i on i.order_id = b.id join product_variant v on v.id = i.product_variant_id
                where b.customer_id = f.customer_id and b.roastery_id = f.roastery_id and not b.is_test and i.quantity > 0) as bought,
          -- Asked of the bags: one order can have some from two roasts.
          array(select distinct i.roast_id from ${BOUGHT} b join order_item i on i.order_id = b.id
                where b.customer_id = f.customer_id and b.roastery_id = f.roastery_id and i.roast_id is not null
                union
                -- A regular order becomes one when orders close, and the letter of the day before has said so.
                select t.roast_id from subscription_turn t join subscription s on s.id = t.subscription_id
                where s.user_id = k.user_id and s.roastery_id = f.roastery_id and t.roast_id is not null
                  and t.status in ('planned', 'set_aside', 'card_failed')) as "inRoasts"
        from f join customer k on k.id = f.customer_id join roastery r on r.id = f.roastery_id
        where r.market_id = ${marketId} and r.takes_orders ${shopId ? sql`and r.id = ${shopId}` : sql``}
          -- "Your coffee is late. You choose", and on the next morning "Blue Door roasts tomorrow": first the one, then the other.
          and not exists (select 1 from ${BOUGHT} o
                          where o.customer_id = f.customer_id and o.roastery_id = f.roastery_id and ${SOMETHING_IS_OPEN})
        order by f.created_at`),

    newCoffees: async (marketId, since) => {
      const rows = await rowsOf(sql<{ id: string; at: Date }>`
        select p.id, p.published_at as at from product p join roastery r on r.id = p.roastery_id
        where r.market_id = ${marketId} and p.status = 'published' and p.published_at > ${since}`);
      return new Map(rows.map((r) => [r.id, r.at]));
    },

    waiters: async (marketId) => {
      const rows = await rowsOf(sql<{ id: string; email: string; product: string | null; words: string }>`
        select w.id, w.email::text as email, w.product_id as product, coalesce(w.query, '') as words
        from waitlist w
        left join product p on p.id = w.product_id
        left join roastery r on r.id = p.roastery_id
        where w.notified_at is null
          and ((w.kind = 'product_back' and r.market_id = ${marketId})
            or (w.kind = 'search_match' and coalesce(w.market_id, ${marketId}) = ${marketId}))
        order by w.created_at`);
      return rows.map((r) => ({
        id: r.id,
        email: r.email,
        for: r.product ? { productId: r.product } : { words: r.words },
      }));
    },

    opened: (marketId, from, until) =>
      rowsOf(sql`
        select r.id as "shopId",
          array(select lower(n.email::text) from waitlist n join listing l on l.id = n.listing_id
                where l.roastery_id = r.id
                union select lower(k.email::text) from roastery_follow x join customer k on k.id = x.customer_id
                where x.roastery_id = r.id
                union select b.email from ${BOUGHT} b where b.roastery_id = r.id and b.email is not null) as known
        from roastery r
        join (select roastery_id, min(starts_at) as at from roastery_fee_assignment group by 1) a
          on a.roastery_id = r.id
        where r.market_id = ${marketId} and r.takes_orders
          and (a.at at time zone r.timezone)::date between ${from} and ${until}
        order by a.at`),

    wantOpenings: async (marketId) => {
      // Near them is where they have bought or whom they follow. Of somebody who did neither we know no city.
      const rows = await rowsOf(sql<{ email: string }>`
        select lower(u.email) as email
        from message_preference m
        join auth_user u on u.id = m.user_id
        cross join lateral (
          select array(
            select r.market_id from roastery_follow f join roastery r on r.id = f.roastery_id
            where f.customer_id = (select k.id from customer k where k.user_id = u.id)
            union select r.market_id from orders o join roastery r on r.id = o.roastery_id
            where o.user_id = u.id and o.status <> 'draft') as markets
        ) x
        where m.channel = 'email' and m.topic = 'openings' and m.enabled
          and (cardinality(x.markets) = 0 or ${marketId} = any (x.markets))`);
      return rows.map((r) => r.email);
    },

    newToThem: (marketId, from, until) =>
      rowsOf<Question>(sql`
        select distinct on (b.id) b.email, i.id, 'again:' || v.product_id as about, b.id as "orderId"
        from ${BOUGHT} b
        join roastery r on r.id = b.roastery_id
        join order_item i on i.order_id = b.id
        join product_variant v on v.id = i.product_variant_id
        join product p on p.id = v.product_id
        where r.market_id = ${marketId} and p.kind = 'coffee' and b.email is not null
          and b.status = 'fulfilled' and not b.is_test and not b.is_gift and b.replaces_order_id is null and i.quantity > 0
          and (b.fulfilled_at at time zone r.timezone)::date between ${from} and ${until}
          and not exists (select 1 from problem_report x where x.order_id = b.id)
          and not exists (select 1 from batch_stop_order x where x.order_id = b.id)
          and not exists (select 1 from account_deletion d where lower(d.email::text) = b.email)
          -- Once for each coffee. Whoever bought it before or again has answered.
          and not exists (
            select 1 from ${BOUGHT} o join order_item oi on oi.order_id = o.id
            join product_variant ov on ov.id = oi.product_variant_id
            left join taste_answer t on t.order_item_id = oi.id
            where o.email = b.email and ov.product_id = v.product_id and not o.is_gift and oi.quantity > 0
              and (o.id <> b.id or t.order_item_id is not null))
        order by b.id, p.sort_order, i.id`),

    solved: (marketId, from, until) =>
      rowsOf<Question>(sql`
        select b.email, p.id, 'right:' || p.id as about, b.id as "orderId"
        from problem_report p
        join ${BOUGHT} b on b.id = p.order_id
        join roastery r on r.id = b.roastery_id
        cross join lateral (
          -- The new bag, once somebody has it. Otherwise the money.
          select coalesce(
            (select max(n.fulfilled_at) from orders n where n.replaces_report_id = p.id and n.status = 'fulfilled'),
            (select max(f.created_at) from refund f where f.problem_report_id = p.id and f.status in ('sent', 'arrived')
             and not exists (select 1 from orders n where n.replaces_report_id = p.id and n.status <> 'cancelled'))
          ) as at
        ) x
        where r.market_id = ${marketId} and b.email is not null and not b.is_test
          and p.status in ('approved', 'closed')
          and (x.at at time zone r.timezone)::date between ${from} and ${until}
          and not exists (select 1 from support_thread t
                          where t.problem_report_id = p.id and t.was_all_right is not null)
          and not exists (select 1 from account_deletion d where lower(d.email::text) = b.email)
        order by x.at`),

    heard: async (who) =>
      who.length === 0
        ? []
        : rowsOf<{ who: string; about: string; shopId: string | null; on: PlainDate }>(sql`
            select who, about, roastery_id as "shopId", told_on as on from told where who = any (${[...who]})`),

    stops: async (who) =>
      who.length === 0
        ? []
        : rowsOf<{ who: string; topic: string; shopId: string | null }>(sql`
            select email_hash as who, topic, roastery_id as "shopId" from email_off
            where email_hash = any (${[...who]})`),

    onPhones: async (emails) => {
      if (emails.length === 0) return [];
      const rows = await rowsOf<{ email: string; topics: string[] }>(sql`
        select lower(u.email) as email, ${ON_PHONE} as topics from auth_user u
        where lower(u.email) = any (${[...emails]}) and exists (select 1 from device d where d.user_id = u.id)`);
      return rows.map((r) => ({ email: r.email, topics: topicsOf(r.topics) }));
    },
    shelves: async (marketId, at) => {
      const rows = await rowsOf<{ id: string; email: string; topics: string[] }>(sql`
        select * from (
          select u.id, lower(u.email) as email, ${ON_PHONE} as topics,
            coalesce(
              (select r.market_id from orders o join roastery r on r.id = o.roastery_id
               where o.user_id = u.id and not o.is_test and o.status not in ('draft', 'cancelled')
               order by o.created_at desc limit 1),
              (select m.id from market m where m.status <> 'planned' order by m.created_at limit 1)) as market_id
          from auth_user u where exists (select 1 from device d where d.user_id = u.id)
        ) x where x.market_id = ${marketId} and x.topics && array['runs_out', 'at_its_best']
        order by x.id`);
      const shelves = await loadShelves(
        trx,
        rows.map((r) => r.id),
        at,
      );
      return rows.flatMap((r) => {
        const shelf = shelves.get(r.id);
        return shelf ? [{ userId: r.id, email: r.email, topics: topicsOf(r.topics), shelf }] : [];
      });
    },

    remember: (told) =>
      asSystem(trx, async () => {
        if (told.length === 0) return;
        await trx
          .insertInto("told")
          .values(told.map((t) => ({ who: t.who, about: t.about, roastery_id: t.shopId, told_on: t.on })))
          .onConflict((c) =>
            c.columns(["who", "about"]).doUpdateSet((e) => ({ told_on: e.ref("excluded.told_on") })),
          )
          .execute();
      }),

    cameBack: (ref, at) =>
      asSystem(trx, async () => {
        const row = await trx
          .updateTable("message_sent")
          .set((e) => ({ bounced_at: e.fn.coalesce("bounced_at", e.val(at)) }))
          .where("provider_ref", "=", ref)
          .returning(["recipient", "template", "order_id"])
          .executeTakeFirst();
        return row?.recipient ? { to: row.recipient, template: row.template, orderId: row.order_id } : null;
      }),

    howMailGoes: (since) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("message_sent")
          .select((e) => [e.fn.countAll<number>().as("sent"), e.fn.count<number>("bounced_at").as("bounced")])
          .where("channel", "=", "email")
          .where("created_at", ">", since)
          .executeTakeFirst();
        return { sent: Number(row?.sent ?? 0), bounced: Number(row?.bounced ?? 0) };
      }),

    waitIsOver: (ids, at) =>
      asSystem(trx, async () => {
        if (ids.length === 0) return;
        await trx.updateTable("waitlist").set({ notified_at: at }).where("id", "in", ids).execute();
      }),
  };
}
