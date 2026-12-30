-- 0075_what_an_order_goes_on_without.sql
-- "We cannot make your Rwanda", and its customer takes the money for it. The order goes on with the other bag. Until now the Rwanda stayed in every
-- list: somebody at the counter looked for two bags, the sticker said "1 of 2", and the numbers of the shop counted a bag that nobody ever got.
-- From now on `quantity` is what is in the order. What it goes on without is counted here, for the receipt and for the page of the order.
alter table order_item add column left_out_bags integer not null default 0 check (left_out_bags >= 0);
alter table order_item drop constraint order_item_quantity_check;
alter table order_item add constraint order_item_quantity_check check (quantity > 0 or (quantity = 0 and left_out_bags > 0));

-- Money that went back before the shop gave the order away. What came back later stays a bag that somebody has had.
update order_item i
   set left_out_bags = i.money_back_bags, quantity = i.quantity - i.money_back_bags, money_back_bags = 0,
       roast_id = case when i.quantity = i.money_back_bags then null else i.roast_id end
  from orders o
 where o.id = i.order_id and i.money_back_bags > 0
   and (o.status in ('placed', 'scheduled', 'roasted', 'ready', 'expired')
        or (o.status in ('shipped', 'fulfilled') and i.roasted_on is null and i.quantity = i.money_back_bags))
   and exists (select 1 from order_item x where x.order_id = o.id and x.id <> i.id and x.quantity > x.money_back_bags);

-- ---- The numbers of a shop ----------------------------------------------------------------------------------------------------------

-- Counted on the day it was handed over: then only what was in it is sold, and what went back before that day never was. Counted on the day it was
-- paid (the sales tax sheet), everything is there, and each refund has a day of its own.
create or replace function app_order_amounts(shop uuid, since date, until date, by_day text default 'handed_over')
  returns table (order_id uuid, number text, ordered_on date, handed_over_on date, tax_filed_by text,
                 status text, fulfillment text, subtotal_cents integer,
                 shipping_cents integer, tax_cents integer, discount_cents integer, total_cents integer,
                 acquisition text, order_seq text, fee_cents integer, card_fee_cents integer,
                 postage_cents integer, new_bag boolean)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select o.id, o.number, app_order_day('paid', o.placed_at, null, r.timezone),
           app_order_day('handed_over', null, t.released_at, r.timezone),
           o.tax_filed_by, o.status, o.fulfillment,
           case o.new_bag_on when 'platform' then coalesce(t.amount_cents, 0) else o.subtotal_cents - gone.coffee end,
           o.shipping_cents - gone.shipping, o.tax_cents - gone.tax, o.discount_cents - gone.ours, o.total_cents - gone.amount,
           o.acquisition, o.order_seq,
           case o.new_bag_on when 'roastery' then -coalesce(t.amount_cents, 0) else o.fee_cents - gone.fee end,
           t.card_fee_cents - gone.card_fee,
           (select sum(s.postage_cents)::int from shipment s
             where s.order_id = o.id and s.postage_paid_by = 'roastery' and s.status <> 'cancelled'),
           o.new_bag_on is not null
    from orders o
    join roastery r on r.id = o.roastery_id
    left join order_transfer t on t.order_id = o.id
    cross join lateral (
      select coalesce(sum(f.coffee_cents), 0)::int as coffee, coalesce(sum(f.shipping_cents), 0)::int as shipping,
             coalesce(sum(f.tax_cents), 0)::int as tax, coalesce(sum(f.ours_cents), 0)::int as ours,
             coalesce(sum(f.amount_cents), 0)::int as amount, coalesce(sum(f.fee_back_cents), 0)::int as fee,
             coalesce(sum(f.card_fee_back_cents), 0)::int as card_fee
      from refund f
      where f.order_id = o.id and f.undoes_sale and by_day <> 'paid' and f.created_at < t.released_at
    ) gone
    where o.roastery_id = shop
      and o.status <> 'draft' and not o.is_test
      and (by_day <> 'paid' or o.new_bag_on is null)
      and app_may_count(shop)
      and app_order_day(by_day, o.placed_at, t.released_at, r.timezone) between since and until
  $$;

create or replace function app_order_bags(shop uuid, since date, until date, by_day text default 'handed_over')
  returns table (order_id uuid, on_day date, product_id uuid, name text, grams integer, quantity integer,
                 unit_price_cents integer, new_bag boolean)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select o.id, app_order_day(by_day, o.placed_at, t.released_at, r.timezone), v.product_id, i.name_snapshot, v.grams,
           i.quantity + case by_day when 'paid' then i.left_out_bags else 0 end,
           case o.new_bag_on when 'roastery' then 0 else i.unit_price_cents end, o.new_bag_on is not null
    from orders o
    join roastery r on r.id = o.roastery_id
    join order_item i on i.order_id = o.id
    join product_variant v on v.id = i.product_variant_id
    left join order_transfer t on t.order_id = o.id
    where o.roastery_id = shop
      and o.status <> 'draft' and not o.is_test
      and (by_day <> 'paid' or o.new_bag_on is null)
      and (by_day = 'paid' or i.quantity > 0)
      and app_may_count(shop)
      and app_order_day(by_day, o.placed_at, t.released_at, r.timezone) between since and until
  $$;

-- "The week so far": an order that was cancelled before anybody had it was never in the sum, so its money does not come off either.
create or replace function app_sold_until(shop uuid, on_day date, here timestamptz, own timestamptz) returns table (place text, cents bigint)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    with zone as (select timezone as tz from roastery where id = shop and app_may_count(shop)),
    rows (place, cents) as (
      select 'eightblocks', (case o.new_bag_on when 'roastery' then 0 else i.unit_price_cents end * i.quantity)::bigint
      from zone join orders o on o.roastery_id = shop join order_transfer t on t.order_id = o.id join order_item i on i.order_id = o.id
      where o.status <> 'draft' and not o.is_test and (t.released_at at time zone tz)::date = on_day and t.released_at <= here
      union all
      select 'eightblocks', -f.coffee_cents::bigint
      from zone join orders o on o.roastery_id = shop join order_transfer t on t.order_id = o.id join refund f on f.order_id = o.id
      where f.undoes_sale and f.created_at >= t.released_at and (f.created_at at time zone tz)::date = on_day and f.created_at <= here
      union all
      select o.place, l.amount_cents::bigint
      from zone join imported_order o on o.roastery_id = shop join imported_order_line l on l.imported_order_id = o.id
      where l.what = 'coffee' and (o.sold_at at time zone tz)::date = on_day and o.sold_at <= own
      union all
      select 'wholesale', b.cents::bigint from zone, app_wholesale_out(shop, on_day, on_day) b)
    select r.place, sum(r.cents)::bigint from rows r group by r.place
  $$;
