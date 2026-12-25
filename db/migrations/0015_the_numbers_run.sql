-- 0015: the owner's numbers run. What the pages 15 to 18 need on top of migration 0008.

-- ---------------------------------------------------------------------------
-- 1. Files with sales and with roasts (Web 18.7, 16.9)
-- ---------------------------------------------------------------------------
-- The lines of such a file hold the owner's amounts. So they wait in a table that our own code cannot read, not in the
-- file store, and they go away the moment the orders are in.

create table business_file (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  kind          text not null check (kind in ('sales', 'roast_log')),
  place         text check (place in ('counter', 'website', 'wholesale')),
  source        text not null check (source in ('shopify', 'square', 'squarespace', 'wix', 'woocommerce', 'csv')),
  name          text not null check (char_length(name) <= 200),
  sheet         jsonb,                    -- as it came. Empty once everything is in
  covers_from   date,                     -- these days have a number now, also the ones without a sale
  covers_until  date,
  brought       integer not null default 0,
  sent_by       text not null,
  sent_at       timestamptz not null default now(),
  done_at       timestamptz,
  check ((kind = 'sales') = (place is not null)),
  check (done_at is null or sheet is null)
);
create index business_file_idx on business_file (roastery_id, sent_at desc);
alter table business_file enable row level security;
grant select, insert, update, delete on business_file to hb_app;
create policy numbers_read on business_file for select to hb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on business_file for all to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (sent_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
grant select, delete on business_file to hb_numbers;
create policy job_read on business_file for select to hb_numbers using (true);
create policy job_tidies on business_file for delete to hb_numbers using (done_at is null);

alter table imported_order
  add column mailed         boolean not null default false,
  add column free_postage   boolean not null default false,   -- the shop paid it itself
  add column business_file_id uuid references business_file (id) on delete set null;
create index imported_order_person_idx on imported_order (own_customer_id) where own_customer_id is not null;

-- ---------------------------------------------------------------------------
-- 2. What a café pays, asked once (Web 18.6)
-- ---------------------------------------------------------------------------
-- A typed "$798 to cafés" says nothing about pounds, and a pound costs them about half of what the counter takes. Null:
-- we take half and say "about".
alter table numbers_setting
  add column wholesale_lb_cents   integer check (wholesale_lb_cents > 0),
  add column wholesale_bag_lb     numeric(5,2) not null default 5 check (wholesale_bag_lb > 0),
  add column wholesale_bag_cents  integer check (wholesale_bag_cents >= 0);

-- ---------------------------------------------------------------------------
-- 3. The names of a state's own forms. Nothing in the code says "Illinois" (Web 17.5)
-- ---------------------------------------------------------------------------
alter table sales_tax_rule
  add column form_name     text not null default '',
  add column site_name     text not null default '',
  add column site_url      text not null default '',
  add column resale_form   text not null default '',
  -- Which line of the form a number goes on: {"tookIn":"1", ...}
  add column form_lines    jsonb not null default '{}';
update sales_tax_rule
   set form_name = 'Form ST-1', site_name = 'MyTax Illinois', site_url = 'https://mytax.illinois.gov/_/',
       resale_form = 'Form CRT-61',
       form_lines = '{"tookIn":"1","comesOff":"2","taxed":"3","general":"4a","generalTax":"4b","groceries":"5c","groceriesTax":"5d","discount":"10","toPay":"25"}'
 where region = 'IL';
-- What a town asks on top and on a form of its own. Shown beside the sheet, counted nowhere.
alter table sales_tax_rate add column note text check (char_length(note) <= 300);
update sales_tax_rate
   set note = 'Chicago’s restaurant tax on drinks and food, 0.5%, goes on a form of the city and is not in here.'
 where region = 'IL' and town = 'Chicago' and kind = 'general';

-- ---------------------------------------------------------------------------
-- 4. The nightly job counts with the same three lists as the pages
-- ---------------------------------------------------------------------------
-- `role` is what the server asked for at the start of the transaction. Inside such a function it is still that one.
create function app_may_count(shop uuid) returns boolean
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select shop = any (app_roastery_ids('numbers')) or current_setting('role', true) = 'hb_numbers'
  $$;
revoke all on function app_may_count(uuid) from public;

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
           case o.new_bag_on when 'platform' then coalesce(t.amount_cents, 0) else o.subtotal_cents end,
           o.shipping_cents, o.tax_cents, o.discount_cents, o.total_cents, o.acquisition, o.order_seq,
           case o.new_bag_on when 'roastery' then -coalesce(t.amount_cents, 0) else o.fee_cents end,
           t.card_fee_cents,
           (select sum(s.postage_cents)::int from shipment s
             where s.order_id = o.id and s.postage_paid_by = 'roastery' and s.status <> 'cancelled'),
           o.new_bag_on is not null
    from orders o
    join roastery r on r.id = o.roastery_id
    left join order_transfer t on t.order_id = o.id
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
    select o.id, app_order_day(by_day, o.placed_at, t.released_at, r.timezone), v.product_id, i.name_snapshot, v.grams, i.quantity,
           case o.new_bag_on when 'roastery' then 0 else i.unit_price_cents end, o.new_bag_on is not null
    from orders o
    join roastery r on r.id = o.roastery_id
    join order_item i on i.order_id = o.id
    join product_variant v on v.id = i.product_variant_id
    left join order_transfer t on t.order_id = o.id
    where o.roastery_id = shop
      and o.status <> 'draft' and not o.is_test
      and (by_day <> 'paid' or o.new_bag_on is null)
      and app_may_count(shop)
      and app_order_day(by_day, o.placed_at, t.released_at, r.timezone) between since and until
  $$;

create or replace function app_order_refunds(shop uuid, since date, until date, by_day text default 'handed_over')
  returns table (order_id uuid, on_day date, coffee_cents integer, tax_cents integer, tax_filed_by text,
                 fee_back_cents integer, card_fee_back_cents integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select f.order_id, (f.created_at at time zone r.timezone)::date, f.coffee_cents, f.tax_cents, o.tax_filed_by,
           f.fee_back_cents, f.card_fee_back_cents
    from refund f
    join orders o on o.id = f.order_id
    join roastery r on r.id = o.roastery_id
    left join order_transfer t on t.order_id = o.id
    where o.roastery_id = shop
      and f.undoes_sale and f.status <> 'failed'
      and app_may_count(shop)
      and (by_day = 'paid' or f.created_at >= t.released_at)
      and (f.created_at at time zone r.timezone)::date between since and until
  $$;
grant execute on function app_order_amounts(uuid, date, date, text), app_order_bags(uuid, date, date, text),
                          app_order_refunds(uuid, date, date, text) to hb_numbers;

create or replace function app_taste_totals(shop uuid)
  returns table (product_id uuid, answers integer, again integer, too_sour integer, too_bitter integer,
                 too_dark integer, too_light integer, tasted_old integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select a.product_id, count(*)::int, count(*) filter (where a.again)::int,
           count(*) filter (where a.because = 'too_sour')::int, count(*) filter (where a.because = 'too_bitter')::int,
           count(*) filter (where a.because = 'too_dark')::int, count(*) filter (where a.because = 'too_light')::int,
           count(*) filter (where a.because = 'tasted_old')::int
    from taste_answer a
    where a.roastery_id = shop
      and (shop = any (app_roastery_ids('staff')) or app_may_count(shop))
    group by a.product_id
    having count(*) >= 5
  $$;

-- Who bought here, for "who comes back" (Web 15.7): a person is a fingerprint of the email, the same one that their own
-- list gives, so somebody who buys at both places is one person. The shop reads the name only of people it brought.
create function app_order_people(shop uuid, since date)
  returns table (order_id uuid, on_day date, person text, name text, brought_by text, follows boolean)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select o.id, app_order_day('handed_over', null, t.released_at, r.timezone),
           md5(lower(coalesce(u.email, c.guest_email::text)) || shop::text),
           case when o.acquisition = 'roastery' then coalesce(o.pickup_name, o.ship_to ->> 'recipient') end,
           o.acquisition,
           exists (select 1 from roastery_follow f where f.roastery_id = shop and f.user_id = o.user_id)
    from orders o
    join roastery r on r.id = o.roastery_id
    join checkout c on c.id = o.checkout_id
    left join auth_user u on u.id = o.user_id
    join order_transfer t on t.order_id = o.id
    where o.roastery_id = shop
      and o.status <> 'draft' and not o.is_test and o.new_bag_on is null
      and t.released_at is not null
      and app_may_count(shop)
      and app_order_day('handed_over', null, t.released_at, r.timezone) >= since
  $$;
revoke all on function app_order_people(uuid, date) from public;
grant execute on function app_order_people(uuid, date) to hb_app, hb_numbers;

-- What else the job looks at: when they are open, until when the license holds, which town they are in.
grant select on pickup_window to hb_numbers;
grant select (roastery_id, kind, valid_until, status) on roastery_license to hb_numbers;
grant select (id, roastery_id, city, region, postal_code) on listing to hb_numbers;
create policy job_read on pickup_window for select to hb_numbers using (true);
create policy job_read on roastery_license for select to hb_numbers using (true);
create policy job_read on listing for select to hb_numbers using (roastery_id is not null);
grant select (roast_schedule_id, is_extra, move_reason) on roast to hb_numbers;
grant select on carrier_holiday to hb_numbers;
create policy job_read on carrier_holiday for select to hb_numbers using (true);

-- ---------------------------------------------------------------------------
-- 5. "Put it in my calendar" (Web 16.1)
-- ---------------------------------------------------------------------------
-- A calendar program knows only the address. The address leads to the person who asked for it, and everything is read
-- with their rights, so somebody who left the team has an address that leads nowhere.
create function calendar_of(token text) returns table (roastery_id uuid, user_id text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select f.roastery_id, f.user_id from calendar_feed f where f.token_hash = token and f.revoked_at is null
  $$;
revoke all on function calendar_of(text) from public;
grant execute on function calendar_of(text) to hb_app;

-- ---------------------------------------------------------------------------
-- 6. What a pound costs, before anybody says how many pounds came (Web 18.2)
-- ---------------------------------------------------------------------------
-- 0 pounds: only the price is known. Such a line tells what beans cost, and never how much green is there.
alter table green_purchase drop constraint green_purchase_pounds_check;
alter table green_purchase add constraint green_purchase_pounds_check check (pounds >= 0);

-- ---------------------------------------------------------------------------
-- 7. One message to a regular who went quiet (Web 15.8)
-- ---------------------------------------------------------------------------
-- The list of regulars knows a person by a fingerprint. Only when an owner or a manager writes to one of them does it
-- become an address: of their own customer who allowed it, or of somebody whom they brought here and who follows them.
create function app_regular(shop uuid, person text)
  returns table (own_customer_id uuid, user_id text, email text, name text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select * from (
      select c.id, null::text, c.email::text, c.name
      from own_customer c
      where c.roastery_id = shop and c.may_write and md5(lower(c.email::text) || shop::text) = person
      union all
      select null::uuid, u.id, u.email, u.name
      from roastery_follow f
      join auth_user u on u.id = f.user_id
      where f.roastery_id = shop and md5(lower(u.email) || shop::text) = person
        and exists (select 1 from orders o where o.roastery_id = shop and o.user_id = u.id and o.acquisition = 'roastery'
                    and o.status <> 'draft')
    ) x
    where shop = any (app_roastery_ids('manager'))
    limit 1
  $$;
revoke all on function app_regular(uuid, text) from public;
grant execute on function app_regular(uuid, text) to hb_app;
