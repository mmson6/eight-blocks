-- 0002_markets_and_indexes.sql
-- 1. Markets: a metro area we operate in. Chicago is the first row, not a special case.
-- 2. Indexes for the queries the product runs most, and for row-level security lookups.

-- ---------------------------------------------------------------------------
-- Markets
-- ---------------------------------------------------------------------------

create table market (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique,
  name              text not null,
  -- planned: built but not public. live: open. paused: hidden from customers.
  status            text not null default 'planned' check (status in ('planned', 'live', 'paused')),
  timezone          text not null,
  country           char(2) not null default 'US',
  currency          char(3) not null default 'usd',
  center_lat        double precision not null,
  center_lng        double precision not null,
  -- State or province codes a roastery in this market may ship to. Data, not code.
  shipping_regions  text[] not null default '{}',
  created_at        timestamptz not null default now()
);

insert into market (slug, name, status, timezone, center_lat, center_lng, shipping_regions)
values ('chicago', 'Chicagoland', 'planned', 'America/Chicago', 41.8781, -87.6298, '{IL}');

-- Neighborhoods belong to a market. The kind is no longer Chicago-specific, and two
-- markets may both have a "downtown".
alter table neighborhood add column market_id uuid references market (id);
update neighborhood set market_id = (select id from market where slug = 'chicago');
alter table neighborhood alter column market_id set not null;
alter table neighborhood drop constraint neighborhood_slug_key;
alter table neighborhood add constraint neighborhood_market_slug_key unique (market_id, slug);
alter table neighborhood drop constraint neighborhood_kind_check;
update neighborhood set kind = 'city_area' where kind = 'chicago_community_area';
alter table neighborhood add constraint neighborhood_kind_check check (kind in ('city_area', 'suburb'));

-- Listings belong to a market. Slugs are unique inside a market.
alter table listing add column market_id uuid references market (id);
update listing set market_id = (select id from market where slug = 'chicago');
alter table listing alter column market_id set not null;
alter table listing drop constraint listing_slug_key;
alter table listing add constraint listing_market_slug_key unique (market_id, slug);
-- No silent "IL": the importer must say which state a listing is in.
alter table listing alter column region drop default;

-- Roasteries belong to a market. No silent Chicago time zone: it is copied from the
-- market when the roastery is created, and can differ if a market spans zones.
alter table roastery add column market_id uuid references market (id);
update roastery set market_id = (select id from market where slug = 'chicago');
alter table roastery alter column market_id set not null;
alter table roastery alter column timezone drop default;

-- A promotion can be limited to one market. Null means every market.
alter table promo_rule add column market_id uuid references market (id);

-- ---------------------------------------------------------------------------
-- Orders know their customer
-- ---------------------------------------------------------------------------
-- A copy of checkout.user_id on each order. It lets "my orders" and the security policy in
-- 0003 use an index on orders directly instead of joining through checkout for every row.
-- Two triggers keep the copy true, so application code cannot forget to.

alter table orders add column user_id text;

create function orders_copy_user_id() returns trigger
  language plpgsql
  as $$
begin
  select c.user_id into new.user_id from checkout c where c.id = new.checkout_id;
  return new;
end $$;

create trigger orders_copy_user_id
  before insert or update of checkout_id on orders
  for each row execute function orders_copy_user_id();

-- When a guest verifies their email, the checkout gains a user id; so do its orders.
create function checkout_propagate_user_id() returns trigger
  language plpgsql
  as $$
begin
  update orders set user_id = new.user_id where checkout_id = new.id;
  return null;
end $$;

create trigger checkout_propagate_user_id
  after update of user_id on checkout
  for each row when (old.user_id is distinct from new.user_id)
  execute function checkout_propagate_user_id();

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

-- Directory: "roasters in this market", and the map's bounding-box query.
create index listing_market_status_idx on listing (market_id, status);
create index listing_geo_idx on listing (market_id, lat, lng) where status <> 'removed';
create index listing_photo_listing_idx on listing_photo (listing_id, sort_order);
create index listing_claim_listing_idx on listing_claim (listing_id);
create index listing_claim_user_idx on listing_claim (user_id);
create index neighborhood_market_idx on neighborhood (market_id);
create index roastery_market_status_idx on roastery (market_id, status);

-- Membership is checked on every roastery-side request (see 0003). Lookup is by user.
create index roastery_member_user_idx on roastery_member (user_id);

-- Catalog: a roastery's published coffees, and a product's variants.
create index product_published_idx on product (roastery_id) where status = 'published';
create index product_variant_product_idx on product_variant (product_id);
create index pickup_window_roastery_idx on pickup_window (roastery_id);
create index import_job_roastery_idx on import_job (roastery_id, created_at desc);

-- Customer: "my orders", and attaching a guest's checkouts once the email is verified.
create index checkout_user_idx on checkout (user_id, created_at desc) where user_id is not null;
create index checkout_guest_email_idx on checkout (guest_email) where user_id is null;
create index orders_user_idx on orders (user_id, created_at desc) where user_id is not null;
create index order_access_token_checkout_idx on order_access_token (checkout_id);
create index customer_roastery_link_user_only_idx on customer_roastery_link (user_id) where user_id is not null;

-- Roastery: order list and statements, newest first.
create index orders_roastery_created_idx on orders (roastery_id, created_at desc);
create index order_item_order_idx on order_item (order_id);
create index order_item_variant_idx on order_item (product_variant_id);

-- Pricing: which plan a roastery is on at a given time.
create index roastery_fee_assignment_roastery_idx on roastery_fee_assignment (roastery_id, starts_at desc);

-- Ledger: statements read entries by order and by checkout.
create index journal_entry_order_idx on journal_entry (order_id) where order_id is not null;
create index journal_entry_checkout_idx on journal_entry (checkout_id) where checkout_id is not null;
create index points_ledger_order_idx on points_ledger (order_id) where order_id is not null;
