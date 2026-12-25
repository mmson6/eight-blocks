import {
  addDays,
  BREW_WAYS,
  type BrewWay,
  type FlavorFamily,
  type HadCoffee,
  LOOK_BACK_DAYS,
  likes,
  localTime,
  type PlainDate,
  type TasteAnswers,
  yourTaste,
} from "@hereabouts/core";
import { sql } from "kysely";
import { type Scoped, withActor } from "../actor";
import type { Database } from "../database";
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
    where o.user_id = ${userId} and o.status = 'fulfilled' and not o.is_test and o.fulfilled_at >= ${since}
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
  withActor(db, { kind: "user", userId }, (trx) => asSystem(trx, () => tasteOf(trx, userId, now)));

/** For "runs out around": what came into the house, and whether something is on its way. */
export async function atHome(trx: Scoped, userId: string, now: Date) {
  const rows = await bagsSince(trx, userId, new Date(now.getTime() - LOOK_BACK_DAYS * DAY));
  const coming = await trx
    .selectFrom("orders")
    .select("id")
    .where("user_id", "=", userId)
    .where("is_test", "=", false)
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
