-- 0001_init.sql
-- Eight Blocks core schema. PostgreSQL 16+.
-- Money is integer cents. Times are timestamptz. Ids are uuid.
-- Auth tables (user, session, account, verification) come from Better Auth's own
-- migration and are not defined here. We reference its user id as text.

create extension if not exists pgcrypto;
create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Places
-- ---------------------------------------------------------------------------

create table neighborhood (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  kind        text not null check (kind in ('chicago_community_area', 'suburb')),
  created_at  timestamptz not null default now()
);

-- A roastery that has joined and can take orders.
create table roastery (
  id                            uuid primary key default gen_random_uuid(),
  slug                          text not null unique,
  name                          text not null,
  status                        text not null default 'onboarding'
                                check (status in ('onboarding', 'active', 'paused', 'offboarded')),
  stripe_account_id             text unique,
  payouts_enabled               boolean not null default false,
  pickup_enabled                boolean not null default true,
  ships                         boolean not null default false,
  free_shipping_threshold_cents integer check (free_shipping_threshold_cents >= 0),
  timezone                      text not null default 'America/Chicago',
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now()
);

create table roastery_member (
  roastery_id uuid not null references roastery (id) on delete cascade,
  user_id     text not null,
  role        text not null check (role in ('owner', 'manager', 'staff')),
  created_at  timestamptz not null default now(),
  primary key (roastery_id, user_id)
);

-- Days the roastery roasts, and the local cutoff for getting into that roast.
create table roast_schedule (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  weekday       smallint not null check (weekday between 0 and 6),
  cutoff_local  time not null,
  unique (roastery_id, weekday)
);

create table pickup_window (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  weekday       smallint not null check (weekday between 0 and 6),
  opens_local   time not null,
  closes_local  time not null,
  check (closes_local > opens_local)
);

-- ---------------------------------------------------------------------------
-- Directory: every Chicagoland roastery, joined or not
-- ---------------------------------------------------------------------------

create table listing (
  id                            uuid primary key default gen_random_uuid(),
  slug                          text not null unique,
  name                          text not null,
  status                        text not null default 'public_info'
                                check (status in ('public_info', 'roastery_confirmed', 'orderable', 'removed')),
  roastery_id                   uuid unique references roastery (id),
  website_url                   text,
  street                        text,
  city                          text,
  region                        text not null default 'IL',
  postal_code                   text,
  lat                           double precision,
  lng                           double precision,
  neighborhood_id               uuid references neighborhood (id),
  hours                         jsonb,
  sells_online                  boolean,
  pickup_offered                boolean,
  free_shipping_threshold_cents integer check (free_shipping_threshold_cents >= 0),
  price_low_cents               integer check (price_low_cents > 0),
  price_high_cents              integer check (price_high_cents > 0),
  roast_note                    text,
  contact_email                 citext,   -- internal only, never rendered
  verified_on                   date,
  verified_by                   text check (verified_by in ('auto', 'desk', 'roastery')),
  source_note                   text,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),
  check (status <> 'orderable' or roastery_id is not null),
  check (price_high_cents is null or price_low_cents is null or price_high_cents >= price_low_cents)
);

create index listing_neighborhood_idx on listing (neighborhood_id) where status <> 'removed';

-- Photos are only ever our own, used with permission, or uploaded by the roastery.
create table listing_photo (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null references listing (id) on delete cascade,
  url           text not null,
  source        text not null check (source in ('own', 'permission', 'roastery_upload')),
  license_note  text,
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now()
);

-- "Tell me when I can buy here."
create table notify_request (
  id                 uuid primary key default gen_random_uuid(),
  listing_id         uuid not null references listing (id) on delete cascade,
  email              citext not null,
  marketing_consent  boolean not null default false,
  created_at         timestamptz not null default now(),
  notified_at        timestamptz,
  unique (listing_id, email)
);

create table outbound_click_daily (
  listing_id  uuid not null references listing (id) on delete cascade,
  day         date not null,
  clicks      integer not null default 0 check (clicks >= 0),
  primary key (listing_id, day)
);

create table listing_claim (
  id            uuid primary key default gen_random_uuid(),
  listing_id    uuid not null references listing (id) on delete cascade,
  user_id       text not null,
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  evidence_url  text,
  created_at    timestamptz not null default now(),
  decided_at    timestamptz
);

-- ---------------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------------

create table product (
  id              uuid primary key default gen_random_uuid(),
  roastery_id     uuid not null references roastery (id) on delete cascade,
  slug            text not null,
  name            text not null,
  kind            text not null default 'coffee' check (kind in ('coffee', 'goods')),
  status          text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  description     text,
  origin          text,
  process         text,
  variety         text,
  tasting_notes   text[] not null default '{}',
  roast_level     text,
  season_ends_on  date,
  import_source   text check (import_source in ('shopify_feed', 'csv')),
  import_ref      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (roastery_id, slug)
);

-- Re-importing the same source item updates the draft instead of duplicating it.
create unique index product_import_ref_idx
  on product (roastery_id, import_source, import_ref)
  where import_ref is not null;

create table product_variant (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references product (id) on delete cascade,
  size_label   text not null,
  grams        integer check (grams > 0),
  grind        text not null default 'whole_bean',
  price_cents  integer not null check (price_cents > 0),
  available    boolean not null default true,
  sku          text
);

create table import_job (
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  source         text not null check (source in ('shopify_feed', 'csv')),
  source_url     text,
  status         text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  created_count  integer not null default 0,
  skipped_count  integer not null default 0,
  error          text,
  created_by     text not null,
  created_at     timestamptz not null default now(),
  finished_at    timestamptz
);

-- ---------------------------------------------------------------------------
-- Customers and attribution
-- ---------------------------------------------------------------------------

create table customer_profile (
  user_id              text primary key,
  display_name         text,
  default_postal_code  text,
  created_at           timestamptz not null default now()
);

-- Who brought this customer to this roastery. First touch wins and is permanent.
-- A row may start with only an email (QR "get roast-day updates" box, or a guest
-- order) and gains user_id once that email is verified.
create table customer_roastery_link (
  id              uuid primary key default gen_random_uuid(),
  roastery_id     uuid not null references roastery (id) on delete cascade,
  user_id         text,
  email           citext,
  source          text not null check (source in ('roastery_qr', 'roastery_link', 'platform')),
  first_touch_at  timestamptz not null default now(),
  locked_at       timestamptz,
  check (user_id is not null or email is not null)
);

create unique index customer_roastery_link_user_idx
  on customer_roastery_link (roastery_id, user_id) where user_id is not null;
create unique index customer_roastery_link_email_idx
  on customer_roastery_link (roastery_id, email) where user_id is null;

-- ---------------------------------------------------------------------------
-- Pricing: fees, promotions, points. All rates are data, not code.
-- ---------------------------------------------------------------------------

create table fee_plan (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  created_at  timestamptz not null default now()
);

create table fee_rule (
  id           uuid primary key default gen_random_uuid(),
  fee_plan_id  uuid not null references fee_plan (id) on delete cascade,
  acquisition  text not null check (acquisition in ('platform', 'roastery')),
  order_seq    text not null check (order_seq in ('first', 'repeat', 'any')),
  rate_bps     integer not null check (rate_bps between 0 and 10000),
  unique (fee_plan_id, acquisition, order_seq)
);

-- Which plan a roastery is on, and when. No current row means 'standard'.
create table roastery_fee_assignment (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  fee_plan_id  uuid not null references fee_plan (id),
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  check (ends_at is null or ends_at > starts_at)
);

create table promo_rule (
  id                            uuid primary key default gen_random_uuid(),
  code                          text not null unique,
  kind                          text not null check (kind in ('first_order_at_roastery')),
  amount_cents                  integer check (amount_cents > 0),
  percent_bps                   integer check (percent_bps between 1 and 10000),
  funded_by                     text not null default 'platform' check (funded_by in ('platform', 'roastery', 'split')),
  requires_platform_first_order boolean not null default true,
  cap_to_platform_fee           boolean not null default true,
  display                       text not null default 'instant' check (display in ('instant', 'shipping_credit', 'points')),
  roastery_id                   uuid references roastery (id),
  active                        boolean not null default true,
  starts_at                     timestamptz not null default now(),
  ends_at                       timestamptz,
  check ((amount_cents is null) <> (percent_bps is null))
);

create table points_policy (
  id                            uuid primary key default gen_random_uuid(),
  points_per_dollar_spent       integer not null default 1 check (points_per_dollar_spent >= 0),
  points_per_dollar_redeemed    integer not null default 50 check (points_per_dollar_redeemed > 0),
  earn_on_zero_fee_orders       boolean not null default false,
  earn_on_discounted_orders     boolean not null default true,
  expiry_months                 integer not null default 12 check (expiry_months > 0),
  effective_from                timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Checkout and orders
-- One checkout = one payment. It holds one order per roastery.
-- ---------------------------------------------------------------------------

create table checkout (
  id                        uuid primary key default gen_random_uuid(),
  user_id                   text,
  guest_email               citext,
  status                    text not null default 'open' check (status in ('open', 'paid', 'failed', 'expired')),
  stripe_payment_intent_id  text unique,
  card_fingerprint          text,
  currency                  char(3) not null default 'usd',
  total_cents               integer not null default 0 check (total_cents >= 0),
  created_at                timestamptz not null default now(),
  paid_at                   timestamptz,
  check (user_id is not null or guest_email is not null)
);

create table orders (
  id                     uuid primary key default gen_random_uuid(),
  checkout_id            uuid not null references checkout (id),
  roastery_id            uuid not null references roastery (id),
  number                 text not null unique,
  status                 text not null default 'placed'
                         check (status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped', 'fulfilled', 'cancelled', 'refunded')),
  fulfillment            text not null check (fulfillment in ('pickup', 'shipping')),
  roast_date             date,
  pickup_code            text,
  ship_to                jsonb,
  shipping_address_hash  text,
  tracking_number        text,
  subtotal_cents         integer not null check (subtotal_cents >= 0),
  shipping_cents         integer not null default 0 check (shipping_cents >= 0),
  tax_cents              integer not null default 0 check (tax_cents >= 0),
  discount_cents         integer not null default 0 check (discount_cents >= 0),
  total_cents            integer not null check (total_cents >= 0),
  acquisition            text not null check (acquisition in ('platform', 'roastery')),
  order_seq              text not null check (order_seq in ('first', 'repeat')),
  fee_bps                integer not null check (fee_bps between 0 and 10000),
  fee_cents              integer not null check (fee_cents >= 0),
  fee_snapshot           jsonb not null,
  promo_snapshot         jsonb,
  points_earned          integer not null default 0 check (points_earned >= 0),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (checkout_id, roastery_id),
  check (fulfillment <> 'shipping' or ship_to is not null)
);

create index orders_roastery_status_idx on orders (roastery_id, status, roast_date);

create table order_item (
  id                  uuid primary key default gen_random_uuid(),
  order_id            uuid not null references orders (id) on delete cascade,
  product_variant_id  uuid not null references product_variant (id),
  name_snapshot       text not null,
  unit_price_cents    integer not null check (unit_price_cents > 0),
  quantity            integer not null check (quantity > 0)
);

-- Lets a guest open their order from the receipt link. Opening it verifies the email.
create table order_access_token (
  id           uuid primary key default gen_random_uuid(),
  checkout_id  uuid not null references checkout (id) on delete cascade,
  token_hash   text not null unique,
  expires_at   timestamptz not null,
  used_at      timestamptz
);

-- One promo per order. Eligibility checks look for an earlier redemption at the
-- same roastery by the same account, card, or shipping address.
create table promo_redemption (
  id                     uuid primary key default gen_random_uuid(),
  promo_rule_id          uuid not null references promo_rule (id),
  order_id               uuid not null unique references orders (id),
  roastery_id            uuid not null references roastery (id),
  user_id                text,
  email                  citext,
  card_fingerprint       text,
  shipping_address_hash  text,
  amount_cents           integer not null check (amount_cents > 0),
  created_at             timestamptz not null default now()
);

create index promo_redemption_card_idx on promo_redemption (roastery_id, card_fingerprint);
create index promo_redemption_addr_idx on promo_redemption (roastery_id, shipping_address_hash);
create index promo_redemption_user_idx on promo_redemption (roastery_id, user_id);

create table points_ledger (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  delta       integer not null check (delta <> 0),
  reason      text not null check (reason in ('earn', 'redeem', 'expire', 'adjust')),
  order_id    uuid references orders (id),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz
);

create index points_ledger_user_idx on points_ledger (user_id, created_at);

-- ---------------------------------------------------------------------------
-- Double-entry ledger. Entries are immutable; corrections are new entries.
-- A posting is positive for a debit and negative for a credit. The postings of
-- one entry must sum to zero; the application enforces this in one transaction.
-- ---------------------------------------------------------------------------

create table account (
  id           uuid primary key default gen_random_uuid(),
  code         text not null,
  name         text not null,
  kind         text not null check (kind in ('asset', 'liability', 'revenue', 'expense')),
  roastery_id  uuid references roastery (id),
  created_at   timestamptz not null default now()
);

create unique index account_code_idx on account (code) where roastery_id is null;
create unique index account_roastery_code_idx on account (roastery_id, code) where roastery_id is not null;

create table journal_entry (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null,
  checkout_id  uuid references checkout (id),
  order_id     uuid references orders (id),
  memo         text,
  occurred_at  timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

create table posting (
  id                uuid primary key default gen_random_uuid(),
  journal_entry_id  uuid not null references journal_entry (id),
  account_id        uuid not null references account (id),
  amount_cents      bigint not null check (amount_cents <> 0)
);

create index posting_account_idx on posting (account_id);
create index posting_entry_idx on posting (journal_entry_id);

-- ---------------------------------------------------------------------------
-- Seed data: starting rates. Change these in the admin screen, not in code.
-- ---------------------------------------------------------------------------

insert into fee_plan (code, name) values
  ('standard',     'Standard: 25% first order, 10% repeat, 0% roastery-acquired'),
  ('partner',      'Early partner: 20% first order, 10% repeat, 0% roastery-acquired'),
  ('friend_trial', 'First partner roastery during the trial: no fees');

insert into fee_rule (fee_plan_id, acquisition, order_seq, rate_bps)
select p.id, r.acquisition, r.order_seq, r.rate_bps
from fee_plan p
join (values
  ('standard',     'platform', 'first',  2500),
  ('standard',     'platform', 'repeat', 1000),
  ('standard',     'roastery', 'any',       0),
  ('partner',      'platform', 'first',  2000),
  ('partner',      'platform', 'repeat', 1000),
  ('partner',      'roastery', 'any',       0),
  ('friend_trial', 'platform', 'first',     0),
  ('friend_trial', 'platform', 'repeat',    0),
  ('friend_trial', 'roastery', 'any',       0)
) as r (plan_code, acquisition, order_seq, rate_bps) on r.plan_code = p.code;

insert into promo_rule (code, kind, amount_cents, funded_by, requires_platform_first_order, cap_to_platform_fee, display)
values ('FIRST_AT_ROASTERY_3', 'first_order_at_roastery', 300, 'platform', true, true, 'instant');

insert into points_policy default values;

insert into account (code, name, kind) values
  ('stripe_clearing',    'Stripe clearing',           'asset'),
  ('roastery_payable',   'Owed to roasteries',        'liability'),
  ('sales_tax_payable',  'Sales tax collected',       'liability'),
  ('points_liability',   'Unredeemed points',         'liability'),
  ('commission_revenue', 'Commission',                'revenue'),
  ('processing_fees',    'Card processing fees',      'expense'),
  ('refund_expense',     'Refunds absorbed',          'expense'),
  ('promo_expense',      'Platform-funded discounts', 'expense');
