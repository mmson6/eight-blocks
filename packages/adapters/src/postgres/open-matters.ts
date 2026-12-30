import { sql } from "kysely";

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
