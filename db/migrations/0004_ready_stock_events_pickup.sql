-- 0004_ready_stock_events_pickup.sql
-- Decisions of 2026-11-12:
--   1. A coffee can be sold roast-to-order or from freshly roasted stock.
--   2. Every coffee has a flavor family, so customers can browse by taste.
--   3. Every view, outbound click, and notify request on a listing is kept as a raw event.
--   4. Pickup is confirmed by name by default; every step of an order leaves an audit record.

-- ---------------------------------------------------------------------------
-- 1. Two ways to sell a coffee
-- ---------------------------------------------------------------------------
-- Roast-to-order needs no stock. Ready stock is a count of bags already roasted, with the
-- date they were roasted. When the count is zero the variant is roast-to-order only.

alter table product_variant add column ready_quantity integer not null default 0 check (ready_quantity >= 0);
alter table product_variant add column ready_roasted_on date;
alter table product_variant add constraint product_variant_ready_has_date
  check (ready_quantity = 0 or ready_roasted_on is not null);

-- How many days after roasting a bag may still be sold as ready stock. A setting per market.
-- 7 is a starting proposal, not a decision; change the row, not the code.
alter table market add column ready_stock_max_age_days integer not null default 7
  check (ready_stock_max_age_days between 1 and 60);

-- What the customer was promised: the roast date of a ready bag, or null for roast-to-order
-- (the order's own roast_date then says when it will be roasted).
alter table order_item add column roasted_on date;

-- ---------------------------------------------------------------------------
-- 2. Flavor family
-- ---------------------------------------------------------------------------

alter table product add column flavor_family text
  check (flavor_family in ('fruity_bright', 'chocolate_nutty', 'bold_dark'));
alter table product add constraint product_published_coffee_has_flavor
  check (status <> 'published' or kind <> 'coffee' or flavor_family is not null);
create index product_flavor_idx on product (flavor_family) where status = 'published';

-- ---------------------------------------------------------------------------
-- 3. Listing events: the sales record for roasteries that have not joined
-- ---------------------------------------------------------------------------
-- One row per thing a visitor did on a listing. Raw and append-only, so any report can be
-- rebuilt later ("we sent you 37 visitors in October"). outbound_click_daily stays as a
-- fast counter; this is the source of truth.
-- visitor_key is a salted hash that changes every day: it counts distinct visitors within
-- a day without identifying anyone or following them across days. No IP address is stored.

create table listing_event (
  id                   bigint generated always as identity primary key,
  listing_id           uuid not null references listing (id) on delete cascade,
  market_id            uuid not null references market (id),
  kind                 text not null check (kind in (
                         'view', 'outbound_click', 'notify_request', 'claim_started',
                         'nearby_roastery_click', 'directions_click')),
  occurred_at          timestamptz not null default now(),
  -- Changes every day, so nobody can be followed. It is on purpose that no column says who looked,
  -- not even for somebody who is signed in: the privacy page (11.10) promises it.
  visitor_key          text,
  referrer_host        text,
  utm_source           text,
  -- For nearby_roastery_click: the joined roastery the visitor went to instead.
  target_roastery_id   uuid references roastery (id)
);

create index listing_event_listing_idx on listing_event (listing_id, occurred_at desc);
create index listing_event_market_kind_idx on listing_event (market_id, kind, occurred_at desc);

alter table listing_event enable row level security;
grant select, insert on listing_event to eb_system;
create policy system_all on listing_event for all to eb_system using (true) with check (true);
-- eb_app gets nothing: events are written by the server and read only in reports.

-- ---------------------------------------------------------------------------
-- 4. Pickup by name, and an audit trail for every order
-- ---------------------------------------------------------------------------

-- name: the customer says their name and staff tap "Hand over".
-- code: staff must also enter the customer's code. A roastery can choose this.
alter table roastery add column pickup_proof text not null default 'name'
  check (pickup_proof in ('name', 'code'));
grant select (pickup_proof), update (pickup_proof) on roastery to eb_app;

-- Who did what to an order, and when. Append-only. This is what we show a card network
-- if a customer disputes a charge: handed over at 10:42 by this staff member, confirmation
-- email sent at 10:42, no reply.
create table order_event (
  id             bigint generated always as identity primary key,
  order_id       uuid not null references orders (id),
  kind           text not null check (kind in (
                   'placed', 'scheduled', 'roasted', 'ready', 'handed_over', 'shipped', 'delivered',
                   'cancelled', 'refunded', 'problem_reported', 'customer_notified')),
  occurred_at    timestamptz not null default now(),
  actor_kind     text not null check (actor_kind in ('system', 'customer', 'roastery_member')),
  actor_user_id  text,
  -- handed_over only: how the pickup was confirmed.
  proof          text check (proof in ('name', 'code', 'qr')),
  note           text,
  check (kind <> 'handed_over' or proof is not null),
  check (actor_kind = 'system' or actor_user_id is not null)
);

create index order_event_order_idx on order_event (order_id, occurred_at);

alter table order_event enable row level security;
grant select, insert on order_event to eb_system;
create policy system_all on order_event for all to eb_system using (true) with check (true);

-- The customer and the roastery team can read an order's history (the orders policy decides
-- which orders they can see). The team can add events to their own orders, as themselves.
grant select on order_event to eb_app;
grant insert (order_id, kind, actor_kind, actor_user_id, proof, note) on order_event to eb_app;
create policy via_order on order_event for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id));
create policy team_insert on order_event for insert to eb_app
  with check (
    actor_kind = 'roastery_member'
    and actor_user_id = (select app_user_id())
    and exists (select 1 from orders o
                where o.id = order_id
                  and o.roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  );
