import {
  addDays,
  BREW_WAYS,
  type BrewWay,
  type FlavorFamily,
  type HadCoffee,
  LOOK_BACK_DAYS,
  likes,
  localTime,
  type NotAgainBecause,
  opinionOf,
  type PlainDate,
  type TasteAnswers,
  yourTaste,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { looksOf, PLAIN } from "../looks";
import { asSystem } from "../roles";

// What somebody likes, and what they still have at home (Web 12.3 to 12.5): from three answers and their last bags.

/** So many of the last bags count, and none that is older than a year. */
const BAGS = 12;
const BAG_COUNTS_DAYS = 365;

export async function tasteAnswers(trx: Scoped, userId: string): Promise<TasteAnswers> {
  const t = await trx
    .selectFrom("taste_profile")
    .selectAll()
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return {
    brew: BREW_WAYS.find((b): b is BrewWay => b === t?.brew_method) ?? null,
    family: t?.flavor_family ?? null,
    bagLastsDays: t?.bag_lasts_days ?? null,
  };
}

/**
 * Bags that somebody has had since a day, the latest first, without those they told us something is wrong with. "I do not like
 * the taste" is a "no" to buying it again, also without an answer to our question.
 */
async function bagsSince(trx: Scoped, userId: string, since: Date) {
  const { rows } = await sql<{
    id: string;
    product_id: string;
    name: string;
    shop: string;
    family: FlavorFamily | null;
    grams: number | null;
    bags: number;
    roasted_on: PlainDate | null;
    had_at: Date;
    timezone: string;
    fulfillment: "pickup" | "shipping";
    best_until_day: number | null;
    again: boolean | null;
  }>`
    select i.id, p.id as product_id, i.name_snapshot as name, r.name as shop, p.flavor_family as family, i.grams,
           (i.quantity - coalesce(bad.bags, 0))::int as bags, i.roasted_on, o.fulfilled_at as had_at, r.timezone,
           o.fulfillment, p.best_until_day,
           case when exists (select 1 from problem_report t where t.order_item_id = i.id and t.reason = 'not_my_taste')
                then false else a.again end as again
    from orders o
    join order_item i on i.order_id = o.id
    join product_variant v on v.id = i.product_variant_id
    join product p on p.id = v.product_id
    join roastery r on r.id = o.roastery_id
    left join taste_answer a on a.order_item_id = i.id
    left join lateral (select sum(b.bags) as bags from problem_report b
                       where b.order_item_id = i.id and b.status = 'approved' and b.reason <> 'not_my_taste') bad on true
    where o.user_id = ${userId} and o.status = 'fulfilled' and not o.is_test and not o.is_gift and o.fulfilled_at >= ${since}
      and i.quantity > coalesce(bad.bags, 0)
    order by o.fulfilled_at desc, i.id
    limit 60`.execute(trx);
  return rows;
}
const DAY = 86_400_000;

/** What stands on 12.4 and in the account: the answers, the bars, and what comes out of them. */
export async function tasteOf(trx: Scoped, userId: string, now: Date) {
  const answers = await tasteAnswers(trx, userId);
  const profile = await trx
    .selectFrom("customer_profile")
    .select("suggest_from_orders")
    .where("user_id", "=", userId)
    .executeTakeFirst();
  const fromOrders = profile?.suggest_from_orders ?? true;
  const had = fromOrders ? await bagsSince(trx, userId, new Date(now.getTime() - BAG_COUNTS_DAYS * DAY)) : [];
  const bags = had
    .flatMap((b) =>
      b.family
        ? Array.from({ length: b.bags }, () => ({ flavorFamily: b.family as FlavorFamily, again: b.again }))
        : [],
    )
    .slice(0, BAGS);
  return {
    answers,
    fromOrders,
    bags: bags.length,
    likes: likes(answers.family, bags),
    taste: yourTaste(answers.family, bags),
  };
}

export const readTaste = (db: Database, userId: string, now: Date) =>
  withLook(db, { kind: "user", userId }, (trx) => asSystem(trx, () => tasteOf(trx, userId, now)));

/** For "runs out around": what came into the house, and whether something is on its way. */
export async function atHome(trx: Scoped, userId: string, now: Date) {
  const rows = await bagsSince(trx, userId, new Date(now.getTime() - LOOK_BACK_DAYS * DAY));
  const coming = await trx
    .selectFrom("orders")
    .select("id")
    .where("user_id", "=", userId)
    .where("is_test", "=", false)
    .where("is_gift", "=", false)
    .where("status", "in", ["placed", "scheduled", "roasted", "ready", "shipped"])
    .limit(1)
    .executeTakeFirst();
  const had = rows.map((b): HadCoffee => {
    const since = localTime(b.had_at, b.timezone).day;
    return {
      id: b.id,
      coffeeId: b.product_id,
      name: b.name,
      shop: b.shop,
      grams: (b.grams ?? 340) * b.bags,
      roastedOn: b.roasted_on ?? addDays(since, -1),
      since,
      get: b.fulfillment,
      bestUntilDay: b.best_until_day,
      again: b.again,
    };
  });
  return { had, onItsWay: coming !== undefined };
}

/** Every coffee somebody has had, the last one first (Web 12.8). One line for each coffee, however many bags it was. */
export const readNotes = (
  db: Database,
  userId: string,
  { now, fileUrl }: { readonly now: Date; readonly fileUrl: (key: string) => string },
) =>
  withLook(db, { kind: "user", userId }, (trx) =>
    asSystem(trx, async () => {
      const { rows } = await sql<{
        product_id: string;
        number: string;
        item: string;
        name: string;
        shop_id: string;
        shop: string;
        shop_slug: string;
        timezone: string;
        market: string;
        market_id: string;
        slug: string;
        has_page: boolean;
        times: number;
        had_at: Date;
        said: boolean | null;
        because: NotAgainBecause | null;
        note: string | null;
        taste_refund: boolean;
        file_key: string | null;
        alt: string | null;
      }>`
        with had as (
          select v.product_id, o.number, i.id as item, i.name_snapshot as name, o.fulfilled_at,
                 row_number() over (partition by v.product_id order by o.fulfilled_at desc, i.id) as nth,
                 o.checkout_id
          from orders o
          join order_item i on i.order_id = o.id
          join product_variant v on v.id = i.product_variant_id
          left join lateral (select sum(b.bags) as bags from problem_report b
                             where b.order_item_id = i.id and b.status = 'approved' and b.reason <> 'not_my_taste') bad on true
          where o.user_id = ${userId} and o.status in ('fulfilled', 'refunded') and o.fulfilled_at is not null and not o.is_test
            and not o.is_gift
            and i.quantity > coalesce(bad.bags, 0)
        )
        select h.product_id, h.number, h.item, h.name, r.id as shop_id, r.name as shop, r.slug as shop_slug, r.timezone,
               m.slug as market, m.id as market_id, p.slug,
               (p.status = 'published' and r.status in ('active', 'paused')) as has_page,
               (select count(distinct x.checkout_id)::int from had x where x.product_id = h.product_id) as times,
               h.fulfilled_at as had_at, a.again as said, a.because,
               (select n.note from taste_answer n where n.user_id = ${userId} and n.product_id = h.product_id
                  and n.note is not null order by n.answered_at desc limit 1) as note,
               exists (select 1 from problem_report t join order_item ti on ti.id = t.order_item_id
                       join product_variant tv on tv.id = ti.product_variant_id
                       join orders tor on tor.id = ti.order_id
                       where tv.product_id = h.product_id and tor.user_id = ${userId}
                         and t.reason = 'not_my_taste' and t.status = 'approved') as taste_refund,
               f.file_key, f.alt
        from had h
        join product p on p.id = h.product_id
        join roastery r on r.id = p.roastery_id
        join market m on m.id = r.market_id
        left join lateral (select t.again, t.because from taste_answer t
                           where t.user_id = ${userId} and t.product_id = h.product_id
                           order by t.answered_at desc limit 1) a on true
        left join lateral (select ph.file_key, ph.alt from product_photo ph
                           where ph.product_id = h.product_id and ph.status = 'ready' order by ph.sort_order limit 1) f on true
        where h.nth = 1
        order by h.fulfilled_at desc, h.name
        limit 300`.execute(trx);
      const last = rows[0];
      const looks = await looksOf(
        trx,
        rows.map((r) => r.product_id),
      );
      const lookOf = (id: string) => {
        const { color, cut } = looks.get(id) ?? PLAIN;
        return { color, bag: cut ? fileUrl(cut) : null };
      };
      const here = last
        ? await trx
            .selectFrom("roastery")
            .select((e) => e.fn.countAll<number>().as("n"))
            .where("market_id", "=", last.market_id)
            .where("status", "in", ["active", "paused"])
            .executeTakeFirstOrThrow()
        : { n: 0 };
      return {
        today: localTime(now, last?.timezone ?? "UTC").day,
        shops: new Set(rows.map((r) => r.shop_id)).size,
        shopsHere: Number(here.n),
        coffees: rows.map((r) => ({
          coffeeId: r.product_id,
          number: r.number,
          item: r.item,
          name: r.name,
          shop: r.shop,
          photo: r.file_key ? { url: fileUrl(r.file_key), alt: r.alt ?? "" } : null,
          look: lookOf(r.product_id),
          page: r.has_page ? { market: r.market, shop: r.shop_slug, coffee: r.slug } : null,
          opinion: opinionOf({ said: r.said, tasteRefund: r.taste_refund, times: r.times }),
          because: r.because,
          note: r.note,
          times: r.times,
          lastOn: localTime(r.had_at, r.timezone).day,
        })),
      };
    }),
  );
