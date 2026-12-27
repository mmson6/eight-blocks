-- 0005_orders_end_to_end.sql
-- Review of 2026-12-23: every situation in docs/FLOWS.md that belongs to the first launch gets
-- a place in the database. Page numbers (Web 7.3) are those of the website design.
--
-- Columns, tables, then security. RULE from 0003 still holds: a new table enables RLS and
-- declares its policies in the same migration.

-- ---------------------------------------------------------------------------
-- 1. The roastery: page, license, pause, days off (Web 6.6, 7.16, 8.6 to 8.10, 9.6)
-- ---------------------------------------------------------------------------

alter table roastery
  add column story            text check (char_length(story) <= 400),
  add column instagram        text,
  add column phone            text,
  add column pickup_note      text,
  add column legal_name       text,
  add column legal_address    text,
  -- Paused: the page stays, no new orders. On paused_until, at 8:00 am, a job turns orders on again.
  -- Null while paused: until the owner turns them on, and we remind them three days after paused_at.
  add column pause_reason     text,
  add column paused_at        timestamptz,
  add column paused_until     date,
  add column accepts_orders   boolean not null default false;

-- Which commission counts: the plan that started last (commissionFor). Two that start in the same
-- second would make that a coin toss.
drop index roastery_fee_assignment_roastery_idx;
create unique index roastery_fee_assignment_roastery_idx on roastery_fee_assignment (roastery_id, starts_at desc);

-- License papers are not public. The team sees its own, only our side decides.
create table roastery_license (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  kind          text not null check (kind in ('retail_food', 'wholesale_food')),
  number        text not null,
  file_key      text not null,
  valid_until   date,                       -- empty: the paper names no end
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_note  text,
  decided_at    timestamptz,
  created_at    timestamptz not null default now()
);

-- The agreement, each version with its first day (Web 6.7). A new one starts 30 days after our letter
-- (5.27) at the earliest. From that day a shop that has not signed it takes no new orders.
create table agreement_version (
  version     text primary key,
  starts_on   date not null unique,
  file_key    text not null,                -- the full text
  changes     text[] not null default '{}', -- what is different, in plain words, for the letter and the page
  told_at     timestamptz,                  -- our letter. Empty only for the first version
  created_at  timestamptz not null default now(),
  constraint agreement_needs_notice check (starts_on >= (told_at at time zone 'UTC')::date + 30),
  constraint agreement_says_what_changes check (told_at is null or cardinality(changes) > 0)
);
create unique index agreement_first_idx on agreement_version ((told_at is null)) where told_at is null;

create table roastery_agreement (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  version      text not null references agreement_version (version),
  signed_by    text not null,
  signed_name  text not null,
  signed_title text not null,
  signed_at    timestamptz not null default now(),
  -- What the page said about fees at that moment, so it can be proven: the plan, and for how many months
  -- from the opening day. No months: it does not end. The offer is `planToOffer` (core).
  fee_plan_id      uuid not null references fee_plan (id),
  fee_plan_months  smallint check (fee_plan_months between 1 and 60),
  unique (roastery_id, version)
);

-- What a shop pays never goes up by surprise (Web 5.27, 10.13; packages/core/src/pricing/fee-change.ts).
-- told_at is our letter. A trial that ends on a day named when the shop signed needs no second lock.
alter table roastery_fee_assignment add column told_at timestamptz;

create function fee_is_dearer(next_plan uuid, now_plan uuid) returns boolean
  language sql stable
  set search_path = public, pg_temp
  as $$
    select bool_or(after.rate_bps > before.rate_bps)
    from fee_rule after join fee_rule before
      on before.acquisition = after.acquisition
     and (before.order_seq = after.order_seq or 'any' in (before.order_seq, after.order_seq))
    where after.fee_plan_id = next_plan and before.fee_plan_id = now_plan
  $$;

create function fees_rise_with_notice() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  -- The day on which something changes: this plan starts, or it ends sooner than we had said.
  ends_sooner constant boolean := tg_op = 'UPDATE' and new.ends_at < coalesce(old.ends_at, 'infinity');
  on_day      constant timestamptz := case when ends_sooner then new.ends_at else new.starts_at end;
  other_plan  uuid;
begin
  select coalesce(
    (select a.fee_plan_id from roastery_fee_assignment a
      where a.roastery_id = new.roastery_id and a.id <> new.id and a.starts_at <= on_day
        and (a.ends_at is null or a.ends_at > on_day)
      order by a.starts_at desc limit 1),
    (select p.id from fee_plan p where p.code = 'standard')) into other_plan;
  if (new.told_at is null or on_day < new.told_at + interval '30 days')
     and exists (select 1 from roastery_agreement g where g.roastery_id = new.roastery_id)
     and (ends_sooner and fee_is_dearer(other_plan, new.fee_plan_id)
          or not ends_sooner and fee_is_dearer(new.fee_plan_id, other_plan))
  then
    raise exception 'A higher fee starts 30 days after the shop was told' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger fees_rise_with_notice before insert or update on roastery_fee_assignment
  for each row execute function fees_rise_with_notice();

-- The rates of a plan stay as they are once a shop has it. New rates are a new plan with a first day.
create function fee_rule_stays() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
begin
  if exists (select 1 from roastery_fee_assignment a where a.fee_plan_id = old.fee_plan_id)
     or exists (select 1 from fee_plan p, roastery_agreement g where p.id = old.fee_plan_id and p.code = 'standard')
  then
    raise exception 'A shop has these rates. Make a new plan with a first day' using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger fee_rule_stays before update or delete on fee_rule
  for each row execute function fee_rule_stays();

create table roastery_notice (          -- "Stop selling here", Web 9.6
  roastery_id     uuid primary key references roastery (id) on delete cascade,
  given_by        text not null,
  given_at        timestamptz not null default now(),
  last_order_on   date not null,
  remove_listing  boolean not null default false,
  feedback        text,
  withdrawn_at    timestamptz
);

create table staff_invite (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  email        citext not null,
  role         text not null check (role in ('owner', 'manager', 'staff')),
  token_hash   text not null unique,
  invited_by   text not null,
  expires_at   timestamptz not null,
  accepted_at  timestamptz,
  created_at   timestamptz not null default now()
);

alter table roast_schedule
  add column cutoff_days_before  smallint not null default 1 check (cutoff_days_before between 0 and 6),
  add column pickup_days_after   smallint not null default 1 check (pickup_days_after between 0 and 6),
  add column pickup_from_local   time not null default '10:00',
  add column max_bags            integer check (max_bags > 0);

create table closure (                  -- days off, Web 8.10
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  starts_on    date not null,
  ends_on      date not null,
  reason       text,
  created_at   timestamptz not null default now(),
  check (ends_on >= starts_on)
);

-- Claims: how they proved it, and the case where the page already has an owner.
alter table listing_claim
  add column method           text check (method in ('email_code', 'phone_code', 'license')),
  add column code_hash        text,
  add column code_expires_at  timestamptz,
  add column code_tries       smallint not null default 0,
  add column disputes_owner   boolean not null default false,
  add column decided_note     text;

-- ---------------------------------------------------------------------------
-- 2. The coffee (Web 1.13, 8.2, 8.11)
-- ---------------------------------------------------------------------------

alter table product
  add column producer      text,
  add column grown_at      text,
  add column brew_guide    jsonb,         -- {method, coffee_g, water_g, temp_c, steps:[{at_s, pour_to_g, text}]}
  add column sale_state    text not null default 'on_sale' check (sale_state in ('on_sale', 'sold_out', 'season_over')),
  add column sort_order    integer not null default 0;

create table product_photo (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references product (id) on delete cascade,
  file_key    text not null,
  alt         text not null,
  sort_order  integer not null default 0
);

-- ---------------------------------------------------------------------------
-- 3. One roast on one day (Web 7.3 to 7.5, 7.17)
-- ---------------------------------------------------------------------------
-- roast_schedule says "every Tuesday". A roast row is one real Tuesday: it can fill up, move,
-- close, and be marked done. Orders point at it, so moving a roast moves every order in it.

create table roast (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  roast_on      date not null,
  cutoff_at     timestamptz not null,
  pickup_from   timestamptz not null,
  max_bags      integer check (max_bags > 0),
  status        text not null default 'open' check (status in ('open', 'closed', 'roasted', 'cancelled')),
  moved_from    date,
  roasted_at    timestamptz,
  roasted_by    text,
  created_at    timestamptz not null default now(),
  unique (roastery_id, roast_on),
  check (cutoff_at < pickup_from),
  check (status <> 'roasted' or roasted_at is not null)
);
create index roast_open_idx on roast (roast_on, roastery_id) where status = 'open';

create table roast_extra_line (         -- orders from their own store, no commission (Web 7.4)
  id          uuid primary key default gen_random_uuid(),
  roast_id    uuid not null references roast (id) on delete cascade,
  product_id  uuid not null references product (id),
  grams       integer not null check (grams > 0),
  note        text,
  added_by    text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. The order, from paid to in your hands
-- ---------------------------------------------------------------------------

-- "Two trips" (Web 2.8) makes two orders at one roastery in one payment. The old rule
-- (one order per roastery per payment) made that impossible.
alter table orders drop constraint orders_checkout_id_roastery_id_key;
alter table orders
  add column part             smallint not null default 1 check (part between 1 and 9),
  add column roast_id         uuid references roast (id),
  add column pickup_name      text,
  add column ready_at         timestamptz,
  add column hold_until       date,
  add column change_until     timestamptz,            -- cancel or change before this moment
  add column fulfilled_at     timestamptz,
  -- "Arrives Apr 19 to 20", as we said it when the order was paid (orders/arrival.ts). Whether a box is
  -- three days late counts from here, also when the carrier changes its mind.
  add column arrives_from     date,
  add column arrives_until    date,
  add constraint orders_arrival check (arrives_until >= arrives_from),
  add column points_used      integer not null default 0 check (points_used >= 0),
  -- What those points were worth on that day. We pay this part, like the first-order discount.
  add column points_cents     integer not null default 0 check (points_cents >= 0),
  add constraint orders_points_are_worth_something check ((points_used = 0) = (points_cents = 0)),
  add constraint orders_adds_up check (
    total_cents = subtotal_cents - discount_cents - points_cents + shipping_cents + tax_cents),
  -- The owner tries it out (Web 7.2, 7.22). Nobody pays, and it never counts.
  add column is_test          boolean not null default false,
  add constraint orders_test_is_free
    check (not is_test or (fee_cents = 0 and discount_cents = 0 and points_earned = 0 and points_used = 0)),
  add constraint orders_checkout_roastery_part_key unique (checkout_id, roastery_id, part);

-- A checkout makes its orders before anybody has paid. Until Stripe says "paid" they are drafts: the
-- customer sees them, the roastery does not, and no number counts them (FLOWS.md, "Paying").
alter table orders drop constraint orders_status_check;
alter table orders
  add constraint orders_status_check check (status in
    ('draft', 'placed', 'scheduled', 'roasted', 'ready', 'shipped', 'fulfilled', 'expired', 'cancelled', 'refunded')),
  add column placed_at timestamptz,                   -- when it was paid
  add constraint orders_paid_or_draft check ((status = 'draft') = (placed_at is null));
alter table orders alter column status set default 'draft';
create index orders_roast_idx on orders (roast_id) where roast_id is not null;
create index orders_hold_idx on orders (hold_until) where status = 'ready';

-- The second lock on the steps of an order. The rules, with who and until when, are in
-- packages/core/src/orders/transitions.ts, and a test compares both lists. It matters when two people
-- press in the same second: the later one meets the new status here, so a cancelled order stays cancelled.
create function order_step_is_possible() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  by_the_roastery constant text[] := array[
    'placed>roasted', 'scheduled>roasted', 'roasted>scheduled', 'scheduled>placed', 'placed>ready',
    'roasted>ready', 'placed>fulfilled', 'scheduled>fulfilled', 'roasted>fulfilled', 'ready>fulfilled',
    'expired>fulfilled', 'fulfilled>ready'];
  by_us constant text[] := by_the_roastery || array[
    'draft>placed', 'placed>scheduled', 'placed>cancelled', 'ready>expired',
    'placed>shipped', 'scheduled>shipped', 'roasted>shipped', 'ready>shipped', 'expired>shipped',
    'shipped>roasted', 'shipped>fulfilled',
    'placed>refunded', 'scheduled>refunded', 'roasted>refunded', 'ready>refunded', 'shipped>refunded',
    'fulfilled>refunded', 'expired>refunded'];
  step constant text := old.status || '>' || new.status;
begin
  if step = any (case when current_user = 'eb_app' then by_the_roastery else by_us end) then
    return new;
  end if;
  raise exception 'An order cannot go from % to %', old.status, new.status using errcode = 'check_violation';
end $$;
create trigger order_step_is_possible before update of status on orders
  for each row when (old.status is distinct from new.status)
  execute function order_step_is_possible();

-- The $3.00 counts once for each person at each roastery: by account, email, card and address (Web
-- 10.14). The row is written before the card is charged, so two open windows cannot both get it. An
-- order that is cancelled or never paid gives it back, and then it can be used again.
alter table promo_redemption add column given_back_at timestamptz;
drop index promo_redemption_user_idx, promo_redemption_card_idx, promo_redemption_addr_idx;
create unique index promo_redemption_user_idx on promo_redemption (roastery_id, user_id)
  where given_back_at is null;
create unique index promo_redemption_email_idx on promo_redemption (roastery_id, email)
  where given_back_at is null;
create unique index promo_redemption_card_idx on promo_redemption (roastery_id, card_fingerprint)
  where given_back_at is null;
create unique index promo_redemption_addr_idx on promo_redemption (roastery_id, shipping_address_hash)
  where given_back_at is null;

alter table order_item
  add column grind text not null default 'whole_bean';

-- Every step an order can go through. See docs/FLOWS.md for who may do what, when.
alter table order_event drop constraint order_event_kind_check;
alter table order_event add constraint order_event_kind_check check (kind in (
  'placed', 'scheduled', 'changed', 'moved', 'roasted', 'ready', 'hold_extended', 'handed_over',
  'label_printed', 'label_cancelled', 'shipped', 'late', 'returned', 'reshipped', 'delivered',
  'expired', 'cancelled', 'refunded', 'problem_reported', 'problem_decided', 'customer_notified', 'undone'));

-- Something changed and the customer may choose (Web 3.15, 3.19 to 3.21, 3.37, 3.43). The kinds and what
-- each offers are in packages/core/src/orders/choices.ts.
create table order_choice (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references orders (id),
  kind            text not null check (kind in (
                    'moved', 'cannot_make', 'returned', 'shop_closed', 'not_ready', 'late')),
  options         jsonb not null,          -- what we offered, with dates and amounts, as shown
  shop_says       text check (char_length(shop_says) between 1 and 280), -- why, in the shop's own words (Web 7.9, 8.19): the customer reads it
  default_option  text not null,           -- what happens with no answer
  answer_by       timestamptz not null,
  chosen          text,
  chosen_at       timestamptz,
  created_at      timestamptz not null default now()
);
create unique index order_choice_open_idx on order_choice (order_id) where chosen is null;

-- Saying nothing is a "yes" only once (whenSilent in choices.ts). When the shop needs longer again, or the
-- same thing goes wrong again, no answer means the money back. For delays: 16 CFR 435.2(b).
create function silence_is_yes_only_once() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
begin
  if exists (select 1 from order_choice c where c.order_id = new.order_id and c.id <> new.id
             and (c.kind = new.kind
                  or (c.kind in ('moved', 'not_ready') and new.kind in ('moved', 'not_ready')))) then
    raise exception 'The second time, no answer means the money back' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger silence_is_yes_only_once before insert or update of default_option on order_choice
  for each row when (new.default_option <> 'refund' and new.kind <> 'returned')
  execute function silence_is_yes_only_once();

create table shipment (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references orders (id),
  carrier          text not null default 'usps',
  service          text not null,
  label_ref        text unique,            -- the label service's id. Empty until it has answered
  tracking_number  text,
  grams            integer check (grams > 0), -- boxOf(), or what the shop typed because its box is heavier (Web 7.12)
  postage_cents    integer not null check (postage_cents >= 0),
  postage_paid_by  text not null check (postage_paid_by in ('customer', 'roastery', 'platform')),
  -- buying: the row is there before we ask for the label. So two taps cannot buy two, and when the label
  -- service is silent we know what to ask for again.
  status           text not null default 'buying' check (status in (
                     'buying', 'label', 'in_transit', 'late', 'delivered', 'returning', 'returned', 'cancelled')),
  expected_on      date,
  first_scan_at    timestamptz,            -- releases the money to the roastery
  delivered_at     timestamptz,
  return_reason    text,
  created_at       timestamptz not null default now(),
  constraint shipment_has_its_label check (status in ('buying', 'cancelled') or label_ref is not null)
);
create index shipment_order_idx on shipment (order_id);
-- "Print label" pressed twice buys one label. The next one needs the first to be cancelled, or back.
create unique index shipment_one_label_idx on shipment (order_id) where status not in ('returned', 'cancelled');
create index shipment_moving_idx on shipment (expected_on) where status in ('in_transit', 'late');

-- What a box costs and how long it takes, before anybody has typed an address (Web 1.11, 1.13). Once a week
-- a job asks the label service for each shop, to the middle of its market, one row for each weight. With an
-- address the exact price is asked (Web 2.3). Days are days on which mail is delivered.
create table shipping_estimate (
  roastery_id   uuid not null references roastery (id) on delete cascade,
  up_to_grams   integer not null check (up_to_grams > 0),
  price_cents   integer not null check (price_cents > 0),
  days_min      smallint not null check (days_min between 1 and 20),
  days_max      smallint not null check (days_max <= 20),
  looked_up_on  date not null,
  primary key (roastery_id, up_to_grams),
  check (days_max >= days_min)
);
create table carrier_holiday (           -- no mail on these days. Next year's list is typed in December
  carrier  text not null default 'usps',
  on_date  date not null,
  name     text not null,
  primary key (carrier, on_date)
);

-- The customer pays once more: a pickup becomes a parcel, or a box that came back goes out again
-- (Web 3.18, 3.20, 3.39). A payment of its own at Stripe, with its own refund. orders.shipping_cents
-- stays what it was in the first payment.
create table postage_payment (
  id                        uuid primary key default gen_random_uuid(),
  order_id                  uuid not null references orders (id),
  because                   text not null check (because in ('changed', 'ship_instead', 'send_again')),
  ship_to                   jsonb not null,
  amount_cents              integer not null check (amount_cents > 0),
  stripe_payment_intent_id  text unique,
  status                    text not null default 'open' check (status in ('open', 'paid', 'failed')),
  created_at                timestamptz not null default now(),
  paid_at                   timestamptz,
  check ((status = 'paid') = (paid_at is not null))
);
create index postage_payment_order_idx on postage_payment (order_id);
-- Two open windows must not pay twice: one open payment for each order, and a pickup becomes a parcel once.
create unique index postage_payment_open_idx on postage_payment (order_id) where status = 'open';
create unique index postage_payment_ship_once_idx on postage_payment (order_id)
  where because = 'ship_instead' and status = 'paid';

create table carrier_pickup (            -- "Ask USPS to collect them", Web 7.12, 7.19
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id),
  carrier       text not null default 'usps',
  on_date       date not null,
  boxes         integer not null check (boxes > 0),
  confirmation  text,                    -- the carrier's number. Empty: asked, no answer yet
  asked_by      text not null,
  cancelled_at  timestamptz,
  created_at    timestamptz not null default now()
);
-- One visit a day. More boxes change the number, not the visits.
create unique index carrier_pickup_day_idx on carrier_pickup (roastery_id, carrier, on_date) where cancelled_at is null;

-- ---------------------------------------------------------------------------
-- 5. When something is wrong (Web 3.11 to 3.16, 3.22 to 3.26, 7.13, 7.15, 10.5, 10.6)
-- ---------------------------------------------------------------------------

create table problem_report (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references orders (id),
  reported_by     text,                    -- null for a guest who came through the receipt link
  reason          text not null check (reason in (
                    'wrong_item', 'missing', 'damaged', 'old_roast', 'not_arrived', 'taste')),
  bags            integer not null default 1 check (bags > 0),
  note            text,
  photo_keys      text[] not null default '{}',
  wants           text not null check (wants in ('replacement', 'refund')),
  amount_cents    integer not null check (amount_cents >= 0),
  status          text not null default 'open' check (status in (
                    'open', 'approved', 'declined', 'second_look', 'closed')),
  decided_by      text,                    -- 'rule' when approved by itself
  decided_at      timestamptz,
  answer          text,
  cost_on         text check (cost_on in ('roastery', 'platform', 'carrier')),
  roastery_disagrees_note  text,
  roastery_disagreed_at    timestamptz,
  created_at      timestamptz not null default now(),
  check (status not in ('approved', 'declined') or decided_at is not null)
);
create index problem_report_order_idx on problem_report (order_id);
create index problem_report_open_idx on problem_report (created_at) where status in ('open', 'second_look');

create table refund (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references orders (id),
  problem_report_id  uuid references problem_report (id),
  amount_cents       integer not null check (amount_cents > 0),
  reason             text not null check (reason in (
                       'cancelled', 'cannot_make', 'moved', 'problem', 'taste', 'not_arrived', 'goodwill')),
  stripe_refund_id   text unique,
  -- waiting: decided, and Stripe has not confirmed it yet. It counts as money that went back, so a
  -- second refund cannot use it, and the customer reads "We are sending it" (FLOWS.md, part 6).
  status             text not null default 'waiting' check (status in ('waiting', 'sent', 'arrived', 'failed')),
  statement_by       date not null,        -- the day we tell the customer
  created_by         text not null,
  created_at         timestamptz not null default now()
);
create index refund_order_idx on refund (order_id);

create table bank_dispute (
  id                 uuid primary key default gen_random_uuid(),
  checkout_id        uuid not null references checkout (id),
  order_id           uuid references orders (id),
  stripe_dispute_id  text not null unique,
  amount_cents       integer not null check (amount_cents > 0),
  reason             text not null,
  respond_by         timestamptz not null,
  status             text not null default 'open' check (status in ('open', 'sent', 'won', 'lost', 'accepted')),
  evidence           jsonb not null default '{}',
  created_at         timestamptz not null default now()
);

create table concern_report (            -- about a roastery, not an order (Web 11.8)
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id),
  kind         text not null check (kind in ('food_safety', 'false_date', 'identity', 'other')),
  body         text not null,
  email        citext,
  -- The law wants a phone number next to the page (15 U.S.C. 45f). One of us types in what a caller says.
  came_by      text not null default 'page' check (came_by in ('page', 'phone')),
  handled_at   timestamptz,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 6. Money going out (Web 9.1, 9.2, 10.15)
-- ---------------------------------------------------------------------------

create table payout (
  id                uuid primary key default gen_random_uuid(),
  roastery_id       uuid not null references roastery (id),
  period_start      date not null,
  period_end        date not null,
  amount_cents      integer not null check (amount_cents >= 0),
  stripe_payout_id  text unique,
  status            text not null default 'planned' check (status in ('planned', 'sent', 'paid', 'failed')),
  failure_note      text,
  arrives_on        date,
  created_at        timestamptz not null default now(),
  unique (roastery_id, period_start),
  check (period_end >= period_start)
);

create table order_transfer (
  order_id            uuid primary key references orders (id),
  roastery_id         uuid not null references roastery (id),
  payout_id           uuid references payout (id),
  amount_cents        integer not null check (amount_cents >= 0),
  card_fee_cents      integer not null check (card_fee_cents >= 0),
  stripe_transfer_id  text unique,
  released_at         timestamptz,         -- handed over, first scan, or day 7
  created_at          timestamptz not null default now()
);
create index order_transfer_payout_idx on order_transfer (payout_id);

-- Accounts that an order needs from paid to payout, next to the eight of 0001. owed_to_customers: a refund
-- that came back because the card is closed. The money is theirs until it is paid another way.
insert into account (code, name, kind) values
  ('postage_difference', 'What labels cost more, or less, than was paid', 'expense'),
  ('postage_payable', 'Postage, until the label is bought',      'liability'),
  ('owed_to_customers', 'Refunds that found no card',            'liability'),
  ('our_bank',        'Our bank account',                        'asset'),
  ('dispute_costs',   'Bank disputes: fees and lost cases',      'expense'),
  ('carrier_claims',  'Paid back by the carrier for lost boxes', 'revenue');

-- Books that do not balance cannot be written. Checked when the transaction ends, because an entry
-- and its lines arrive one after the other.
create function entry_sums_to_zero() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  entry uuid;
begin
  if tg_table_name = 'journal_entry' then entry := new.id; else entry := new.journal_entry_id; end if;
  if (select coalesce(sum(p.amount_cents), 1) from posting p where p.journal_entry_id = entry) <> 0 then
    raise exception 'Journal entry % does not sum to zero', entry using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger entry_sums_to_zero after insert on journal_entry
  deferrable initially deferred for each row execute function entry_sums_to_zero();
create constraint trigger entry_sums_to_zero after insert on posting
  deferrable initially deferred for each row execute function entry_sums_to_zero();

-- ---------------------------------------------------------------------------
-- 7. The customer
-- ---------------------------------------------------------------------------

create table saved_address (
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  label        text,
  recipient    text not null,
  street       text not null,
  unit         text,
  city         text not null,
  region       text not null,
  postal_code  text not null,
  note         text,
  checked      text not null default 'unknown' check (checked in ('ok', 'unit_missing', 'overruled', 'unknown')),
  is_default   boolean not null default false,
  created_at   timestamptz not null default now()
);
create index saved_address_user_idx on saved_address (user_id);
create unique index saved_address_default_idx on saved_address (user_id) where is_default;

create table roastery_follow (
  user_id      text not null,
  roastery_id  uuid not null references roastery (id) on delete cascade,
  roast_days   boolean not null default true,
  new_coffee   boolean not null default true,
  favorite     boolean not null default false,
  created_at   timestamptz not null default now(),
  primary key (user_id, roastery_id)
);
-- Somebody at the counter types only an email and hears before each roast (Web 1.12). No account needed.
-- Once the same email is confirmed it becomes a roastery_follow, and this row goes.
create table email_follow (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  email        citext not null,
  created_at   timestamptz not null default now(),
  primary key (roastery_id, email)
);

-- One switch per kind of message. Order messages are not here: they are always sent.
create table message_preference (
  user_id     text not null,
  channel     text not null check (channel in ('email', 'push')),
  topic       text not null check (topic in (
                'roast_days', 'new_coffee', 'openings', 'one_question', 'runs_out', 'at_its_best', 'offers')),
  enabled     boolean not null,
  updated_at  timestamptz not null default now(),
  primary key (user_id, channel, topic)
);

-- "Delete my account" (Web 4.7, App 8.33 to 8.36). It waits until the last order has arrived. Then
-- the name is gone from here too, and only the day and the reason stay.
create table account_deletion (
  id         uuid primary key default gen_random_uuid(),
  user_id    text unique,
  because    text check (because in (
               'buys_elsewhere', 'too_many_messages', 'too_expensive', 'no_roaster_near', 'second_account')),
  asked_at   timestamptz not null default now(),
  done_at    timestamptz,
  check ((done_at is null) = (user_id is not null))
);
create index account_deletion_open_idx on account_deletion (asked_at) where done_at is null;

-- "Stop this account" (Web 10.20). The pay button says no and shows how to write to us. What is
-- already paid goes on. The email is kept too, so a guest or a new account is the same person.
create table account_stop (
  id          uuid primary key default gen_random_uuid(),
  user_id     text,
  email       citext,
  because     text not null check (char_length(because) between 1 and 500),
  stopped_by  text not null,
  stopped_at  timestamptz not null default now(),
  lifted_at   timestamptz,
  check (user_id is not null or email is not null)
);
create index account_stop_user_idx on account_stop (user_id) where lifted_at is null;
create index account_stop_email_idx on account_stop (email) where lifted_at is null;

-- "Your email changed. Was that not you? Change it back." (Web 5.44). After that the old address goes.
create table email_change (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  old_email   citext not null,
  new_email   citext not null,
  token_hash  text not null unique,
  changed_at  timestamptz not null default now(),
  undo_until  timestamptz not null,
  undone_at   timestamptz,
  check (undo_until > changed_at)
);
create index email_change_user_idx on email_change (user_id);

-- "Tell me when": back in stock, roastery back, area opens, a search finds something.
-- One message, then the row is done. (For listings, notify_request stays.)
create table waitlist (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('product_back', 'roastery_back', 'area_opens', 'region_ships', 'search_match')),
  product_id   uuid references product (id) on delete cascade,
  roastery_id  uuid references roastery (id) on delete cascade,
  query        text,                       -- ZIP, state or search words
  email        citext not null,
  created_at   timestamptz not null default now(),
  notified_at  timestamptz,
  check ((kind = 'product_back') = (product_id is not null)),
  check ((kind = 'roastery_back') = (roastery_id is not null)),
  check (kind in ('product_back', 'roastery_back') or query is not null)
);
-- Asked twice is told once.
create unique index waitlist_open_idx on waitlist (kind, product_id, roastery_id, query, email) nulls not distinct
  where notified_at is null;

-- "Stop these emails" (Web 4.12): one tap in the email, without signing in, also for somebody who has no
-- account. Every email that sells something needs it, and the job that sends asks here first. We keep a
-- fingerprint of the address, not the address, so the stop holds after an account is deleted.
create table email_off (
  email_hash   text not null,
  topic        text not null check (topic in (
                 'roast_days', 'new_coffee', 'openings', 'one_question', 'tell_me_when', 'offers', 'listing_report',
                 'from_roaster', 'everything')),
  roastery_id  uuid references roastery (id) on delete cascade,  -- null: from everybody
  off_at       timestamptz not null default now(),
  check (topic <> 'from_roaster' or roastery_id is not null)
);
create unique index email_off_once_idx on email_off (email_hash, topic, roastery_id) nulls not distinct;

create table support_thread (            -- Web 10.21, App 8.38
  id           uuid primary key default gen_random_uuid(),
  user_id      text,
  email        citext,
  order_id     uuid references orders (id),
  roastery_id  uuid references roastery (id),
  about        text not null,
  status       text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at   timestamptz not null default now(),
  check (user_id is not null or email is not null)
);
create index support_thread_open_idx on support_thread (created_at) where status = 'open';
create index support_thread_user_idx on support_thread (user_id) where user_id is not null;

create table support_message (
  id           bigint generated always as identity primary key,
  thread_id    uuid not null references support_thread (id) on delete cascade,
  author       text not null check (author in ('customer', 'us', 'roastery')),
  author_id    text,
  body         text not null check (char_length(body) between 1 and 4000),
  created_at   timestamptz not null default now()
);
create index support_message_thread_idx on support_message (thread_id, id);

-- ---------------------------------------------------------------------------
-- 8. Where is "near"? (Web 1.1, 1.8, 1.19, 1.25; App 1.5 to 1.7, 1.21)
-- ---------------------------------------------------------------------------
-- "0.8 mi", the three closest roasts and the 40 miles are worked out from these points
-- (packages/core/src/directory/near.ts), so nobody has to ask a map service while a page opens.

alter table neighborhood
  add column center_lat double precision check (center_lat between -90 and 90),
  add column center_lng double precision check (center_lng between -180 and 180);

-- Every ZIP code of the country, not only ours, so somebody in Milwaukee hears how far away we are.
-- Loaded from a public list. The name people see is the neighborhood's, if the ZIP code belongs to one.
create table postal_area (
  country          char(2) not null default 'US',
  postal_code      text not null,
  city             text not null,
  region           text not null,
  lat              double precision not null check (lat between -90 and 90),
  lng              double precision not null check (lng between -180 and 180),
  neighborhood_id  uuid references neighborhood (id) on delete set null,
  primary key (country, postal_code)
);
create index postal_area_city_idx on postal_area (country, lower(city), region);
create index postal_area_neighborhood_idx on postal_area (neighborhood_id) where neighborhood_id is not null;
alter table postal_area enable row level security;
grant select on postal_area to eb_app;
create policy public_read on postal_area for select to eb_app using (true);
grant select on shipping_estimate, carrier_holiday to eb_app;
create policy public_read on shipping_estimate for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy public_read on carrier_holiday for select to eb_app using (true);
grant select, insert, update, delete on postal_area to eb_system;
create policy system_all on postal_area for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- 9. Running the place
-- ---------------------------------------------------------------------------

-- A change writes its event in the same transaction. The worker delivers it.
create table outbox (
  id            bigint generated always as identity primary key,
  kind          text not null,
  payload       jsonb not null,
  available_at  timestamptz not null default now(),
  delivered_at  timestamptz,
  attempts      integer not null default 0,
  last_error    text,
  created_at    timestamptz not null default now()
);
create index outbox_waiting_idx on outbox (available_at, id) where delivered_at is null;

-- What we sent, so nothing is ever sent twice and support can see it.
create table message_sent (
  id            bigint generated always as identity primary key,
  dedupe_key    text not null unique,      -- for example 'ready:<order id>:email'
  template      text not null,
  channel       text not null check (channel in ('email', 'push', 'sms')),
  recipient     text not null,
  order_id      uuid references orders (id),
  provider_ref  text,
  opened_at     timestamptz,
  bounced_at    timestamptz,
  created_at    timestamptz not null default now()
);
create index message_sent_order_idx on message_sent (order_id) where order_id is not null;

-- Pressing "Pay" twice, or a phone that lost its signal, never charges twice.
create table idempotency_key (
  key           text primary key,
  actor         text not null,
  request_hash  text not null,
  response      jsonb,
  created_at    timestamptz not null default now()
);

-- Who changed what. Append-only for everyone (Web 10.17).
create table audit_log (
  id           bigint generated always as identity primary key,
  actor        text not null,
  action       text not null,
  target_kind  text not null,
  target_id    text not null,
  before       jsonb,
  after        jsonb,
  created_at   timestamptz not null default now()
);
create index audit_log_target_idx on audit_log (target_kind, target_id, id desc);

-- Who may open our own pages (Web 10.17, 10.18). Nobody else can sign in there, and nobody can
-- without the second step.
create table our_staff (
  email          citext primary key,
  name           text not null,
  can            text not null check (can in ('everything', 'answer_customers')),
  passkey_since  timestamptz,
  added_by       text not null,
  added_at       timestamptz not null default now(),
  removed_at     timestamptz
);

-- Switches for a bad day (Web 10.22).
create table switch (
  key         text primary key,
  enabled     boolean not null,
  value       text,
  changed_by  text not null default 'migration',
  changed_at  timestamptz not null default now()
);
insert into switch (key, enabled, value) values
  ('take_orders', true, null), ('take_payments', true, null), ('send_payouts', true, null),
  ('send_messages', true, null), ('first_order_discount', true, null), ('text_messages', false, null),
  ('min_app_version', true, '1.0'), ('banner', false, null);

-- ---------------------------------------------------------------------------
-- 10. Rules that are settings (proposed values until Mike confirms them)
-- ---------------------------------------------------------------------------

-- 0004 had this one under another name. One rule, one setting: ready_sale_days.
alter table market drop column ready_stock_max_age_days;
alter table market
  add column pickup_hold_days         integer not null default 7  check (pickup_hold_days between 1 and 30),
  add column shop_closed_extra_days   integer not null default 2  check (shop_closed_extra_days between 0 and 14),
  add column report_days              integer not null default 14 check (report_days between 1 and 90),
  add column auto_approve_cents       integer not null default 2500 check (auto_approve_cents >= 0),
  add column parcel_late_days         integer not null default 3  check (parcel_late_days between 1 and 14),
  add column nearby_miles             integer not null default 40 check (nearby_miles between 1 and 200),
  add column support_answer_hours     integer not null default 4  check (support_answer_hours between 1 and 72),
  add column ready_sale_days          integer not null default 7  check (ready_sale_days between 1 and 21),
  add column partner_places           integer not null default 10 check (partner_places >= 0),
  add column partner_months           integer not null default 6  check (partner_months between 1 and 60),
  add column notice_from_hour         integer not null default 7  check (notice_from_hour between 0 and 23),
  add column notice_until_hour        integer not null default 21 check (notice_until_hour between 1 and 24),
  add constraint market_notice_hours check (notice_from_hour < notice_until_hour);

-- ---------------------------------------------------------------------------
-- 11. Security
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array[
    'roastery_license','agreement_version','roastery_agreement','roastery_notice','staff_invite','closure','product_photo',
    'roast','roast_extra_line','order_choice','shipping_estimate','carrier_holiday','shipment','postage_payment','carrier_pickup','problem_report','refund','bank_dispute',
    'concern_report','payout','order_transfer','saved_address','roastery_follow','email_follow','message_preference',
    'account_deletion','account_stop','email_change','our_staff','waitlist','email_off','support_thread','support_message','outbox','message_sent','idempotency_key','audit_log','switch']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_system', t);
    execute format('create policy system_all on %I for all to eb_system using (true) with check (true)', t);
  end loop;
end $$;

revoke update, delete on audit_log, support_message from eb_system;

-- Public page facts.
grant select (story, instagram, phone, pickup_note, legal_name, legal_address, pause_reason, paused_at, paused_until,
              accepts_orders) on roastery to eb_app;
grant update (story, instagram, phone, pickup_note, pause_reason, paused_at, paused_until, accepts_orders)
  on roastery to eb_app;

grant select on closure, product_photo to eb_app;
-- Who pressed "roasted" and how many bags fit are the team's business, not the public's.
grant select (id, roastery_id, roast_on, cutoff_at, pickup_from, status, moved_from, roasted_at, created_at) on roast to eb_app;
create policy public_read on closure for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy public_read on roast for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy public_read on product_photo for select to eb_app
  using (exists (select 1 from product p where p.id = product_id));

grant insert, update, delete on closure to eb_app;
create policy manager_write on closure for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
grant insert, update, delete on product_photo to eb_app;
create policy team_write on product_photo for all to eb_app
  using (exists (select 1 from product p where p.id = product_id
                 and p.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])))
  with check (exists (select 1 from product p where p.id = product_id
                 and p.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));

-- Roasts are created, moved and closed by our side, because every change also writes to
-- customers. The team sees them and adds its own orders to the plan.
grant select, insert, update, delete on roast_extra_line to eb_app;
create policy team_all on roast_extra_line for all to eb_app
  using (exists (select 1 from roast r where r.id = roast_id
                 and r.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])))
  with check (added_by = (select app_user_id()) and exists (select 1 from roast r where r.id = roast_id
                 and r.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));

-- Papers and money: owners and managers read their own. Staff never see money.
grant select (id, roastery_id, kind, number, valid_until, status, decided_note, decided_at, created_at)
  on roastery_license to eb_app;
create policy manager_read on roastery_license for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
grant select on agreement_version, roastery_agreement, roastery_notice to eb_app;
create policy public_read on agreement_version for select to eb_app using (true);
create policy manager_read on roastery_agreement for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy owner_read on roastery_notice for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
grant select (id, roastery_id, email, role, expires_at, accepted_at, created_at) on staff_invite to eb_app;
create policy owner_read on staff_invite for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
grant select (id, roastery_id, period_start, period_end, amount_cents, status, failure_note, arrives_on, created_at)
  on payout to eb_app;
create policy manager_read on payout for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
grant select (order_id, roastery_id, payout_id, amount_cents, card_fee_cents, released_at) on order_transfer to eb_app;
create policy manager_read on order_transfer for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- Orders: new columns, then everything that hangs off an order follows the orders policy.
grant select (part, roast_id, pickup_name, placed_at, ready_at, hold_until, change_until, fulfilled_at, arrives_from,
              arrives_until, points_used, points_cents)
  on orders to eb_app;
-- The team sees an order from the moment it is paid, and can never turn it back into a draft.
drop policy own_or_team_read on orders;
create policy own_or_team_read on orders for select to eb_app
  using (
    user_id = (select app_user_id())
    or checkout_id = (select app_checkout_id())
    or (status <> 'draft' and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  );
drop policy team_update on orders;
create policy team_update on orders for update to eb_app
  using (status <> 'draft' and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (status <> 'draft' and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
grant select on order_choice to eb_app;
create policy via_order on order_choice for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id));
grant select (id, order_id, carrier, service, tracking_number, postage_cents, postage_paid_by, status, expected_on,
              first_scan_at, delivered_at, return_reason, created_at, grams) on shipment to eb_app;
create policy via_order on shipment for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id));

-- What the customer paid later is between the customer and us. The team sees the label, not the payment.
grant select (id, order_id, because, ship_to, amount_cents, status, created_at, paid_at) on postage_payment to eb_app;
create policy customer_read on postage_payment for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id
                 and (o.user_id = (select app_user_id()) or o.checkout_id = (select app_checkout_id()))));

-- The request to the mail carrier goes through our server. The team sees it.
grant select on carrier_pickup to eb_app;
create policy team_read on carrier_pickup for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

-- A report is seen by the customer and the roastery, but a taste report only by the customer:
-- the roastery is never told who disliked its coffee. decided_by stays internal.
grant select (id, order_id, reason, bags, note, photo_keys, wants, amount_cents, status, decided_at, answer, cost_on,
              roastery_disagrees_note, roastery_disagreed_at, created_at) on problem_report to eb_app;
create policy customer_read on problem_report for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id
                 and (o.user_id = (select app_user_id()) or o.checkout_id = (select app_checkout_id()))));
create policy team_read on problem_report for select to eb_app
  using (reason <> 'taste' and exists (select 1 from orders o where o.id = order_id
                 and o.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));

-- Refunds are the customer's business. The roastery sees the effect in its statement.
grant select (id, order_id, amount_cents, reason, status, statement_by, created_at) on refund to eb_app;
create policy customer_read on refund for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id
                 and (o.user_id = (select app_user_id()) or o.checkout_id = (select app_checkout_id()))));

-- The customer's own things.
grant select, insert, update, delete on saved_address, roastery_follow, message_preference to eb_app;
create policy own_all on saved_address for all to eb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));
create policy own_all on roastery_follow for all to eb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));
create policy own_all on message_preference for all to eb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));

-- Asking to be deleted, and changing one's mind while an order is still on the way.
grant select, insert (user_id, because), delete on account_deletion to eb_app;
create policy own_all on account_deletion for all to eb_app
  using (user_id = (select app_user_id()) and done_at is null)
  with check (user_id = (select app_user_id()) and done_at is null);

-- Anyone may ask to be told, or report a concern. Nobody on eb_app can read these back.
grant insert (kind, product_id, roastery_id, query, email) on waitlist to eb_app;
create policy anyone_insert on waitlist for insert to eb_app with check (true);
grant insert (roastery_id, email) on email_follow to eb_app;
create policy anyone_insert on email_follow for insert to eb_app
  with check (exists (select 1 from roastery r where r.id = roastery_id));
grant insert (roastery_id, kind, body, email) on concern_report to eb_app;
create policy anyone_insert on concern_report for insert to eb_app
  with check (exists (select 1 from roastery r where r.id = roastery_id));

-- Conversations with us: only the person who wrote. Writing goes through the server.
grant select (id, order_id, roastery_id, about, status, created_at) on support_thread to eb_app;
create policy own_read on support_thread for select to eb_app using (user_id = (select app_user_id()));
grant select (id, thread_id, author, body, created_at) on support_message to eb_app;
create policy via_thread on support_message for select to eb_app
  using (exists (select 1 from support_thread t where t.id = thread_id));

-- The app and the site must know when orders are off.
grant select (key, enabled, value) on switch to eb_app;
create policy public_read on switch for select to eb_app using (true);

-- The label "Test" on an order, for both sides.
grant select (is_test) on orders to eb_app;

-- A test order walks through the steps and does nothing else: no money, no label, no points, and
-- no report that would end up in a pattern. A clock job deletes it after a day.
create function not_for_a_test_order() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  if new.order_id is not null and (select o.is_test from orders o where o.id = new.order_id) then
    raise exception 'A test order has no %', tg_table_name using errcode = 'check_violation';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['refund','order_transfer','problem_report','shipment','postage_payment','points_ledger',
                           'journal_entry']
  loop
    execute format('create trigger not_for_a_test_order before insert on %I
      for each row execute function not_for_a_test_order()', t);
  end loop;
end $$;

-- eb_app gets nothing on: bank_dispute, outbox, message_sent, idempotency_key, audit_log, account_stop, email_off,
-- email_change, our_staff.
