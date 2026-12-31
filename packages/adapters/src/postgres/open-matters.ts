import { sql } from "kysely";
import type { Scoped } from "./actor";

/** Reports that are not over. */
export const NOT_OVER = sql`('open', 'second_look', 'calling', 'waits_for_shop', 'waits_for_photo', 'waits_for_customer')`;

/**
 * A roast was stopped, and for the order `b` nothing is settled yet. A stop that was taken back counts as long as somebody who was told
 * has not chosen: what the email promised stays (docs/PROBLEMS.md, part 4). `s` is the stop.
 */
export const STOP_COUNTS = sql<boolean>`(b.choice is null and (s.reopened_at is null or s.told_at is not null))`;

/**
 * A bag of a stopped roast never leaves the shop (`mayLeaveTheShop`). Whoever came for the other coffee of the same order went home without it, so it
 * does not stand on their shelf, and nobody asks how it was. `o` is the order, `i` the line, `v` its size.
 */
export const STAYED_IN_THE_SHOP = sql<boolean>`(o.fulfillment = 'pickup' and exists (
  select 1 from batch_stop s where s.roasted_on = i.roasted_on and s.stopped_at < o.fulfilled_at
    and (s.reopened_at is null or s.reopened_at > o.fulfilled_at)
    and (v.product_id = s.product_id
         or i.made_of @> jsonb_build_array(jsonb_build_object('product_id', s.product_id::text)))))`;

/**
 * The shop or the mail says that they have it, and they do not: somebody else picked it up, or no box was at the door. We believed them, and another bag
 * comes instead. If the bag was found and handed over later, it is theirs again. `o` is the order.
 */
export const NEVER_CAME = sql<boolean>`(exists (
  select 1 from problem_report r where r.order_id = o.id and r.order_item_id is null and r.status = 'approved'
    and r.reason in ('given_to_someone_else', 'not_here') and r.decided_at >= o.fulfilled_at))`;

/** This line is from a stopped roast, so nobody hands it over or mails it. `i` is the line, `v` its size. */
const HELD = sql<boolean>`exists (
  select 1 from batch_stop s left join batch_stop_order b on b.batch_stop_id = s.id and b.order_id = i.order_id
  where s.roasted_on = i.roasted_on
    and (v.product_id = s.product_id
         or i.made_of @> jsonb_build_array(jsonb_build_object('product_id', s.product_id::text)))
    and (s.reopened_at is null or (b.order_id is not null and ${STOP_COUNTS})))`;

/**
 * Nothing of the order `o` can leave the shop now: every bag of it is from a stopped roast (`isAllHeld`), or nobody can make one and the customer has
 * not said what they want instead.
 */
export const CANNOT_LEAVE = sql<boolean>`(
  not exists (select 1 from order_item i join product_variant v on v.id = i.product_variant_id
              where i.order_id = o.id and i.quantity > 0 and not ${HELD})
  or exists (select 1 from order_choice c where c.order_id = o.id and c.chosen is null and c.kind = 'cannot_make'))`;

/** They did not get this bag when they came for the others, or it cannot leave now. `o` is the order, `i` the line, `v` its size. */
export const NOT_FOR_THEM = sql<boolean>`(case when o.fulfillment = 'pickup' and o.fulfilled_at is not null
  then ${STAYED_IN_THE_SHOP} else ${HELD} end)`;

/** Bags of these orders that nobody hands over, by the order. */
export async function heldBackIn(
  trx: Scoped,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  const held = new Map<string, string[]>();
  if (orderIds.length === 0) return held;
  const { rows } = await sql<{ id: string; order_id: string }>`
    select i.id, i.order_id
    from order_item i
    join product_variant v on v.id = i.product_variant_id
    where i.order_id = any(${orderIds}::uuid[]) and i.quantity > 0 and ${HELD}`.execute(trx);
  for (const r of rows) held.set(r.order_id, [...(held.get(r.order_id) ?? []), r.id]);
  return held;
}

/** Bags of this order that nobody can make, and the customer has not said what they want instead. */
export async function missingNow(trx: Scoped, orderId: string): Promise<readonly string[]> {
  const { rows } = await sql<{ items: string | null }>`
    select c.options -> 'offers' ->> 'items' as items from order_choice c
    where c.order_id = ${orderId} and c.chosen is null and c.kind = 'cannot_make'`.execute(trx);
  return rows[0]?.items?.split(",") ?? [];
}

/**
 * The customer of the order `o` has to say how it goes on. A day that moved for the first time is none of these questions: whoever says nothing
 * takes the new one.
 */
export const CUSTOMER_CHOOSES = sql<boolean>`(
  exists (select 1 from order_choice c
          where c.order_id = o.id and c.chosen is null and c.default_option not in ('new_day', 'wait'))
  or exists (select 1 from batch_stop_order b join batch_stop s on s.id = b.batch_stop_id
             where b.order_id = o.id and s.told_at is not null and ${STOP_COUNTS}))`;

/** Somebody has to answer first about the order `o`: the customer, the shop, or one of us. */
export const SOMETHING_IS_OPEN = sql<boolean>`(
  exists (select 1 from order_choice c where c.order_id = o.id and c.chosen is null)
  or exists (select 1 from problem_report p where p.order_id = o.id and p.status in ${NOT_OVER})
  or exists (select 1 from batch_stop_order b join batch_stop s on s.id = b.batch_stop_id
             where b.order_id = o.id and ${STOP_COUNTS}))`;
