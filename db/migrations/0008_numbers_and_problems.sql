-- 0008_numbers_and_problems.sql
-- Two things that belong together: what goes wrong with an order, and the numbers an owner runs the
-- shop with. docs/PROBLEMS.md and docs/NUMBERS.md explain the rules; packages/core does the sums.
--
-- The promise on Web 18.1, "we at Eight Blocks see your numbers only when you let us", is kept here:
--   * eb_system (checkout, worker, admin pages) has no right on any table of part 3 to 9.
--   * eb_numbers prepares the Monday review and the reminders. It sees amounts, never a customer's
--     name or address.
--   * Our own people read them as eb_app, and only while a row in support_access is running (0007).

-- ===========================================================================
-- PROBLEMS
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. What a customer can report (Web 3.11 to 3.35, 7.13, 10.5, 10.6)
-- ---------------------------------------------------------------------------
-- The 23 kinds are the ones in packages/core/src/problems/handling.ts, where each has its rule.

alter table problem_report drop constraint problem_report_reason_check;
alter table problem_report drop constraint problem_report_wants_check;
alter table problem_report drop constraint problem_report_status_check;
alter table problem_report drop constraint problem_report_cost_on_check;

update problem_report set
  reason = case reason
    when 'wrong_item' then 'wrong_coffee' when 'missing' then 'missing_bag' when 'damaged' then 'damaged_box'
    when 'old_roast' then 'old_date' when 'not_arrived' then 'not_here' when 'taste' then 'not_my_taste' else reason end,
  wants = case wants when 'replacement' then 'new_bag' else wants end;

alter table problem_report
  add constraint problem_report_reason_check check (reason in (
    'late', 'not_here', 'damaged_box', 'came_back_address', 'came_back_carrier',
    'shop_closed', 'not_ready', 'not_found', 'given_to_someone_else',
    'wrong_coffee', 'wrong_grind', 'missing_bag', 'too_little', 'torn_bag',
    'old_date', 'burnt_or_stale', 'bad_smell_or_mold', 'foreign_object',
    'not_my_taste', 'felt_ill', 'charged_twice', 'refund_missing', 'discount_missing')),
  add constraint problem_report_wants_check check (wants in (
    'new_bag', 'refund', 'ship_again', 'more_days', 'answer')),
  add constraint problem_report_status_check check (status in (
    'tip_given', 'waits_for_photo', 'waits_for_customer', 'waits_for_shop', 'calling',
    'open', 'approved', 'declined', 'second_look', 'closed')),
  add constraint problem_report_cost_on_check check (cost_on in ('roastery', 'platform', 'carrier', 'customer', 'nobody')),
  add column order_item_id  uuid references order_item (id),
  -- The coffee and its roast day, copied, so "two people say the same about one roast" is one lookup.
  add column product_id     uuid references product (id),
  add column roasted_on     date,
  add column answers        jsonb not null default '{}',   -- the two or three questions we asked
  -- "Only for this call" (Web 3.31, App 5.41): whoever closes the call has to take the number out.
  add column call_phone     text,
  add constraint problem_report_phone_only_to_call check (call_phone is null or status = 'calling'),
  add column first_answer_at timestamptz,
  -- "That is right", or "I disagree" with a photo of the pack list (Web 7.13, 7.15).
  add column roastery_agreed_at   timestamptz,
  add column roastery_photo_keys  text[] not null default '{}',
  add constraint problem_report_one_answer check (roastery_agreed_at is null or roastery_disagreed_at is null);
create index problem_report_batch_idx on problem_report (product_id, roasted_on) where product_id is not null;
-- "Send" pressed twice is one report. When it is decided, the same bag can be reported again.
create unique index problem_report_open_once_idx on problem_report (order_id, order_item_id, reason) nulls not distinct
  where status not in ('approved', 'declined', 'closed');

alter table refund drop constraint refund_reason_check;
alter table refund add constraint refund_reason_check check (reason in (
  'cancelled', 'cannot_make', 'moved', 'problem', 'taste', 'not_arrived', 'goodwill',
  'batch_stopped', 'charged_twice', 'discount', 'became_pickup'));
-- What a refund is made of. The shop's numbers and the state's form take off the coffee, not what
-- the customer got, and only when the shop is the one who gave it back.
alter table refund
  -- true: the sale was undone. The shop gives its price back (its mistake), or never got it (cancelled).
  -- false: we paid the customer, or the mail will, and the shop keeps its money.
  add column undoes_sale     boolean not null,
  add column coffee_cents    integer not null check (coffee_cents >= 0),           -- at list price
  add column ours_cents      integer not null default 0 check (ours_cents >= 0),   -- our $3.00 and points in it: back to us
  add column tax_cents       integer not null default 0 check (tax_cents >= 0),
  add column shipping_cents  integer not null default 0 check (shipping_cents >= 0),
  add constraint refund_adds_up check (amount_cents = coffee_cents - ours_cents + tax_cents + shipping_cents),
  -- Null: from the first payment. Else from the postage that was paid later (0005).
  add column postage_payment_id uuid references postage_payment (id),
  add constraint refund_of_postage_only
    check (postage_payment_id is null or (coffee_cents = 0 and ours_cents = 0 and tax_cents = 0)),
  -- The shop's mistake costs it what it got for the bag, not the price on the shelf. Our commission comes
  -- back to it, and we carry the card fee, which Stripe keeps: 22.00 - 4.40 - 0.65 = 16.95 (feesBackFor).
  add column fee_back_cents       integer not null default 0 check (fee_back_cents >= 0),
  add column card_fee_back_cents  integer not null default 0 check (card_fee_back_cents >= 0),
  add constraint refund_fees_back check (
    fee_back_cents + card_fee_back_cents <= coffee_cents
    and (undoes_sale or fee_back_cents + card_fee_back_cents = 0)),
  -- 2: more money after "Ask us to look again" (Web 3.16).
  add column look smallint not null default 1 check (look in (1, 2));
-- One report is paid once, also when a rule and one of us decide it in the same second.
create unique index refund_once_for_a_report_idx on refund (problem_report_id, look, postage_payment_id)
  nulls not distinct where problem_report_id is not null and status <> 'failed';

-- Nobody gets back more than was paid, whoever presses the button and however often. Stripe stops us
-- only at the whole payment, and one payment can hold the orders of several roasteries.
create function refund_within_payment() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  paid record;
  back record;
begin
  -- Charged twice: the second charge goes back, and the order goes on.
  if new.reason = 'charged_twice' then return new; end if;
  -- The lock lets a second refund of this order wait until the first one is written.
  select o.subtotal_cents as coffee, o.discount_cents + o.points_cents as ours, o.tax_cents as tax,
         o.shipping_cents as shipping
    into paid from orders o where o.id = new.order_id for update;
  if new.postage_payment_id is not null then
    select 0 as coffee, 0 as ours, 0 as tax, p.amount_cents as shipping into paid
      from postage_payment p
      where p.id = new.postage_payment_id and p.order_id = new.order_id and p.status = 'paid';
    if not found then
      raise exception 'This postage was not paid for this order' using errcode = 'check_violation';
    end if;
  end if;
  select coalesce(sum(f.coffee_cents), 0) as coffee, coalesce(sum(f.ours_cents), 0) as ours,
         coalesce(sum(f.tax_cents), 0) as tax, coalesce(sum(f.shipping_cents), 0) as shipping
    into back from refund f
    where f.order_id = new.order_id and f.status <> 'failed' and f.reason <> 'charged_twice'
      and f.postage_payment_id is not distinct from new.postage_payment_id;
  if back.coffee + new.coffee_cents > paid.coffee or back.tax + new.tax_cents > paid.tax
     or back.shipping + new.shipping_cents > paid.shipping
     or (paid.coffee - back.coffee - new.coffee_cents) - (paid.ours - back.ours - new.ours_cents) < 0 then
    raise exception 'A refund cannot be more than what was paid' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger refund_within_payment before insert on refund
  for each row execute function refund_within_payment();

alter table order_event drop constraint order_event_kind_check;
alter table order_event add constraint order_event_kind_check check (kind in (
  'placed', 'scheduled', 'changed', 'moved', 'roasted', 'ready', 'hold_extended', 'handed_over',
  'label_printed', 'label_cancelled', 'shipped', 'late', 'returned', 'reshipped', 'delivered',
  'expired', 'cancelled', 'refunded', 'problem_reported', 'problem_decided', 'customer_notified', 'undone',
  'shop_asked', 'shop_answered', 'batch_stopped', 'batch_choice'));

alter table market
  add column person_from_reports  integer not null default 3  check (person_from_reports >= 2),
  add column batch_from_reports   integer not null default 2  check (batch_from_reports >= 2),
  add column shop_answer_hours    integer not null default 24 check (shop_answer_hours between 1 and 72);

-- "Is this bag on your shelf?" (Web 14.2, 5.57). No answer in time means the customer is right.
create table shop_question (
  id                 uuid primary key default gen_random_uuid(),
  problem_report_id  uuid not null unique references problem_report (id),
  roastery_id        uuid not null references roastery (id),
  asked_at           timestamptz not null default now(),
  answer_by          timestamptz not null,
  answer             text check (answer in ('mixed_up', 'still_here', 'was_here', 'no_answer')),
  note               text check (char_length(note) <= 1000),
  answered_by        text,                -- null when the time ran out
  answered_at        timestamptz,
  check ((answer is null) = (answered_at is null))
);
create index shop_question_open_idx on shop_question (answer_by) where answer is null;
create index shop_question_roastery_idx on shop_question (roastery_id) where answer is null;

-- ---------------------------------------------------------------------------
-- 2. Stopping a whole batch, boxes the mail lost, problems from the shop's own counter
-- ---------------------------------------------------------------------------

create table batch_stop (               -- Web 14.3, 14.4, 10.25
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id),
  product_id     uuid not null references product (id),
  roasted_on     date not null,
  batch_numbers  smallint[] not null default '{}',        -- empty: every batch of that day
  -- quality: it does not taste right. safety: nobody should drink it, and a phone rings.
  kind           text not null check (kind in ('quality', 'safety')),
  stopped_by     text not null check (stopped_by in ('roastery', 'us', 'rule')),
  actor          text,
  message        text not null check (char_length(message) between 1 and 1000),
  stopped_at     timestamptz not null default now(),
  told_at        timestamptz,
  choose_by      date,                    -- after this day whoever said nothing gets a refund
  authority_told_at timestamptz,
  reopened_at    timestamptz
);
-- Pressed twice is stopped once, so nobody gets two emails. A safety stop can still follow a quality stop.
create unique index batch_stop_running_idx on batch_stop (product_id, roasted_on, kind, batch_numbers)
  where reopened_at is null;

create table batch_stop_order (
  batch_stop_id  uuid not null references batch_stop (id) on delete cascade,
  order_id       uuid not null references orders (id),
  bags           integer not null check (bags > 0),
  read_at        timestamptz,
  choice         text check (choice in ('new_bag', 'refund')),
  chosen_by      text check (chosen_by in ('customer', 'time')),
  chosen_at      timestamptz,
  primary key (batch_stop_id, order_id),
  check ((choice is null) = (chosen_at is null))
);

-- A new bag for one that went wrong (FLOWS.md, "A new bag"; packages/core/src/problems/new-bag.ts). It is
-- an order of its own: same payment, same roastery, the next letter (EB-1042-C), and nothing to pay. So it
-- stands in the roast plan and on the pack list, it gets its sticker and its label, somebody asks when
-- nobody presses "Ready", and the customer follows it like any order.
alter table orders
  add constraint orders_same_payment_key unique (id, checkout_id, roastery_id),
  -- The order that was paid. If the new bag goes wrong too, the next one still points here, because a
  -- refund can only belong to the order that holds the money.
  add column replaces_order_id   uuid,
  add column replaces_report_id  uuid references problem_report (id),
  add column replaces_stop_id    uuid references batch_stop (id),
  -- Who carries it. order_transfer holds what the shop gets for it: its full price if the mistake was not
  -- its own, else our commission on the first bag.
  add column new_bag_on          text check (new_bag_on in ('roastery', 'platform')),
  add constraint orders_replaces_fkey foreign key (replaces_order_id, checkout_id, roastery_id)
    references orders (id, checkout_id, roastery_id),
  add constraint orders_new_bag_is_free check (
    case when replaces_order_id is null
      then num_nonnulls(replaces_report_id, replaces_stop_id, new_bag_on) = 0
      else num_nonnulls(replaces_report_id, replaces_stop_id) = 1 and new_bag_on is not null
        and replaces_order_id <> id and not is_test
        and subtotal_cents = 0 and shipping_cents = 0 and tax_cents = 0 and discount_cents = 0
        and total_cents = 0 and fee_cents = 0 and points_used = 0 and points_earned = 0
    end);
create index orders_replaces_idx on orders (replaces_order_id) where replaces_order_id is not null;
-- One report brings one new bag, and so does one stopped roast for each order in it.
create unique index orders_new_bag_for_report_idx on orders (replaces_report_id) where status <> 'cancelled';
create unique index orders_new_bag_for_stop_idx on orders (replaces_stop_id, replaces_order_id)
  where replaces_stop_id is not null and status <> 'cancelled';
grant select (replaces_order_id, replaces_report_id, replaces_stop_id, new_bag_on) on orders to eb_app;

-- "Still to do" on 14.4. The team ticks it off, with who and when. The last one holds what happened.
create table batch_stop_step (
  batch_stop_id  uuid not null references batch_stop (id) on delete cascade,
  roastery_id    uuid not null references roastery (id),
  step           text not null check (step in ('shelf', 'cafes', 'own_website', 'counter_sign', 'written_down')),
  note           text check (char_length(note) <= 2000),
  done_by        text not null,
  done_at        timestamptz not null default now(),
  primary key (batch_stop_id, step),
  check (step <> 'written_down' or note is not null)
);

create table carrier_claim (            -- Web 10.27. The customer never waits for this.
  id            uuid primary key default gen_random_uuid(),
  shipment_id   uuid not null unique references shipment (id),
  kind          text not null check (kind in ('lost', 'damaged')),
  worth_cents   integer not null check (worth_cents > 0),
  can_send_from date not null,
  send_until    date not null,
  sent_at       timestamptz,
  answer        text check (answer in ('paid', 'refused')),
  paid_cents    integer check (paid_cents >= 0),
  answered_at   timestamptz,
  check (send_until >= can_send_from)
);
create index carrier_claim_open_idx on carrier_claim (send_until) where sent_at is null;

create table saved_answer (             -- Web 10.26
  id          uuid primary key default gen_random_uuid(),
  about       text not null unique,
  body        text not null,
  times_used  integer not null default 0,
  updated_at  timestamptz not null default now()
);

create table own_problem (              -- Web 14.6: from their counter, website or a café
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  place        text not null check (place in ('counter', 'website', 'wholesale')),
  happened_on  date not null,
  kind         text not null check (kind in ('wrong_grind', 'wrong_coffee', 'torn_bag', 'burnt_or_stale', 'late', 'other')),
  product_id   uuid references product (id),
  roasted_on   date,
  solved_with  text not null check (solved_with in ('new_bag', 'money_back', 'sorry')),
  cost_cents   integer not null default 0 check (cost_cents >= 0),
  note         text check (char_length(note) <= 500),
  added_by     text not null,
  created_at   timestamptz not null default now()
);
create index own_problem_roastery_idx on own_problem (roastery_id, happened_on desc);

-- One question a week after an order: would you buy it again? The roastery sees totals only.
create table taste_answer (
  order_item_id  uuid primary key references order_item (id) on delete cascade,
  roastery_id    uuid not null references roastery (id) on delete cascade,
  product_id     uuid not null references product (id) on delete cascade,
  user_id        text,
  again          boolean not null,
  because        text check (because in ('too_sour', 'too_bitter', 'too_dark', 'too_light', 'tasted_old')),
  answered_at    timestamptz not null default now()
);
create index taste_answer_product_idx on taste_answer (roastery_id, product_id);

-- ===========================================================================
-- NUMBERS. Everything below belongs to the roastery. Money is in cents, weights in pounds.
-- ===========================================================================

do $$
begin
  create role eb_numbers nologin;
exception when duplicate_object or unique_violation then null;
end $$;
grant usage on schema public to eb_numbers;
grant execute on function app_user_id(), app_checkout_id(), app_roastery_ids(text) to eb_numbers;

-- ---------------------------------------------------------------------------
-- 3. The set-up (Web 18.1 to 18.6)
-- ---------------------------------------------------------------------------

create table numbers_setting (
  roastery_id        uuid primary key references roastery (id) on delete cascade,
  started_at         timestamptz not null default now(),
  start_done_at      timestamptz,
  -- "Tell me before the bank falls under this."
  cash_floor_cents   integer not null default 0 check (cash_floor_cents >= 0),
  -- Part of what was kept that is put aside for income tax. The owner or the accountant sets it.
  income_tax_bps     integer check (income_tax_bps between 0 and 6000),
  -- How often the state wants a return, from the state's own letter. Null: we show what is usual.
  sales_tax_every    text check (sales_tax_every in ('month', 'quarter', 'year')),
  -- Rent and wages carry the drinks too. What milk, cups and pastries take from each dollar of them.
  sells_drinks_too   boolean not null default false,
  drinks_cost_bps    integer not null default 3000 check (drinks_cost_bps between 0 and 10000),
  updated_at         timestamptz not null default now()
);

create table place_rate (               -- what a sale costs at their own register and on their own website
  roastery_id       uuid not null references roastery (id) on delete cascade,
  place             text not null check (place in ('counter', 'website')),
  card_rate_bps     integer not null check (card_rate_bps between 0 and 2000),
  card_fixed_cents  integer not null default 0 check (card_fixed_cents between 0 and 500),
  -- What the shop pays itself for one mailed order: the box, and the postage when it ships free.
  box_cents           integer not null default 0 check (box_cents >= 0),
  free_postage_cents  integer not null default 0 check (free_postage_cents >= 0),
  updated_at        timestamptz not null default now(),
  primary key (roastery_id, place)
);

create table supplier (                 -- importers, bag printers, the landlord
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  name         text not null,
  contact      text,
  email        citext,
  -- Days from an order until it stands in the shop.
  lead_days    smallint not null default 14 check (lead_days between 0 and 120),
  pay_when     text not null default 'on_order' check (pay_when in ('on_order', 'on_arrival', 'net_15', 'net_30')),
  created_at   timestamptz not null default now(),
  unique (roastery_id, name)
);

create table green_lot (                -- one green coffee in the shop (Web 16.4, 16.6)
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  supplier_id  uuid references supplier (id),
  name         text not null,
  lot_code     text,
  harvest      text,
  bag_lb       numeric(6,1) not null default 132 check (bag_lb > 0),
  safety_days  smallint not null default 7 check (safety_days between 0 and 60),
  -- The importer has no more of it. The page must not promise the coffee for longer.
  is_last      boolean not null default false,
  closed_on    date,
  created_at   timestamptz not null default now()
);
create index green_lot_roastery_idx on green_lot (roastery_id) where closed_on is null;

create table coffee_made_of (           -- "60% Brazil, 40% Sumatra"
  product_id    uuid not null references product (id) on delete cascade,
  green_lot_id  uuid not null references green_lot (id) on delete cascade,
  roastery_id   uuid not null references roastery (id) on delete cascade,
  share_bps     integer not null check (share_bps between 1 and 10000),
  primary key (product_id, green_lot_id)
);
create index coffee_made_of_lot_idx on coffee_made_of (green_lot_id);

create function blend_adds_up() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  coffee uuid := coalesce(new.product_id, old.product_id);
  total  integer;
begin
  select sum(share_bps) into total from coffee_made_of where product_id = coffee;
  if total is not null and total <> 10000 then
    raise exception 'The parts of a blend add up to 100 percent, not to %', round(total / 100.0, 1)
      using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger blend_adds_up after insert or update or delete on coffee_made_of
  deferrable initially deferred for each row execute function blend_adds_up();

create table bag_cost (                 -- what a size costs besides the beans
  product_variant_id  uuid primary key references product_variant (id) on delete cascade,
  roastery_id         uuid not null references roastery (id) on delete cascade,
  packaging_cents     integer not null check (packaging_cents >= 0),      -- bag, valve, label
  box_cents           integer not null default 0 check (box_cents >= 0),  -- when it is mailed
  updated_at          timestamptz not null default now()
);

create table coffee_loss (              -- weight lost in the roaster
  product_id   uuid primary key references product (id) on delete cascade,
  roastery_id  uuid not null references roastery (id) on delete cascade,
  loss_bps     integer not null check (loss_bps between 0 and 4000),
  -- usual: light 12, medium 15, dark 20 percent. weighed: the median of their own batches.
  comes_from   text not null default 'usual' check (comes_from in ('usual', 'typed', 'weighed')),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. Green coffee and roasting (Web 16.4 to 16.10)
-- ---------------------------------------------------------------------------

create table green_purchase (           -- ordered, on its way, arrived
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  green_lot_id   uuid not null references green_lot (id) on delete cascade,
  pounds         numeric(8,1) not null check (pounds > 0),
  cents_per_lb   integer not null check (cents_per_lb > 0),              -- delivered
  ordered_on     date,
  expected_on    date,
  arrived_on     date,
  receipt_id     uuid,
  added_by       text not null,
  created_at     timestamptz not null default now(),
  check (coalesce(ordered_on, arrived_on) is not null)
);
create index green_purchase_lot_idx on green_purchase (green_lot_id, arrived_on desc);
create index green_purchase_waiting_idx on green_purchase (roastery_id) where arrived_on is null;

create table green_count (              -- "Count the shelf"
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  green_lot_id  uuid not null references green_lot (id) on delete cascade,
  counted_at    timestamptz not null default now(),
  pounds        numeric(8,1) not null check (pounds >= 0),
  books_pounds  numeric(8,1),             -- what we had expected, to show the difference later
  counted_by    text not null
);
create index green_count_lot_idx on green_count (green_lot_id, counted_at desc);

create table roasted_count (            -- bags on the shelf, counted once for the end of the year
  id                  uuid primary key default gen_random_uuid(),
  roastery_id         uuid not null references roastery (id) on delete cascade,
  product_variant_id  uuid not null references product_variant (id) on delete cascade,
  counted_on          date not null,
  bags                integer not null check (bags >= 0),
  counted_by          text not null,
  unique (product_variant_id, counted_on)
);

create table roast_batch (              -- green in, roasted out
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  product_id    uuid not null references product (id) on delete cascade,
  roast_id      uuid references roast (id) on delete set null,
  batch_number  smallint not null default 1 check (batch_number > 0),
  roasted_at    timestamptz not null,
  green_lb      numeric(6,2) not null check (green_lb > 0),
  roasted_lb    numeric(6,2) not null check (roasted_lb >= 0),
  comes_from    text not null default 'typed' check (comes_from in ('typed', 'file')),
  external_id   text,                     -- the roast's id in Artisan or Cropster
  note          text check (char_length(note) <= 500),
  weighed_by    text not null,
  created_at    timestamptz not null default now(),
  check (roasted_lb <= green_lb)
);
create index roast_batch_product_idx on roast_batch (roastery_id, product_id, roasted_at desc);
create unique index roast_batch_file_idx on roast_batch (roastery_id, external_id) where external_id is not null;
-- "House Espresso, batch 2 of 3" is saved once, or the green coffee would be used up twice.
create unique index roast_batch_typed_idx on roast_batch (roast_id, product_id, batch_number)
  where comes_from = 'typed' and roast_id is not null;

-- Coffee nobody paid for (Web 18.8): tastings, gifts, a burnt batch, bags that got too old. Its beans
-- and bags cost money in the week it happened. What nobody wrote down shows up at the next count.
create table coffee_not_sold (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  product_id   uuid references product (id) on delete set null,   -- null: a bit of everything
  on_date      date not null,
  pounds       numeric(6,1) not null check (pounds > 0),          -- roasted
  because      text not null check (because in ('tasting', 'gift', 'burnt', 'too_old', 'other')),
  added_by     text not null,
  created_at   timestamptz not null default now()
);
create index coffee_not_sold_idx on coffee_not_sold (roastery_id, on_date);

-- ---------------------------------------------------------------------------
-- 5. Sales from everywhere else (Web 18.4, 18.6 to 18.8). Ours are counted from orders.
-- ---------------------------------------------------------------------------
-- What counts as a sale is in docs/NUMBERS.md: without tax and tips, minus refunds, a gift card when
-- it is used, wholesale on the day the coffee goes out, ours on the day it is handed over.

create table sales_total (              -- one number for one place and a few days
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  place         text not null check (place in ('counter', 'website', 'wholesale', 'other')),
  -- Kept apart, so drinks do not blur what the coffee brings, and because the state taxes them differently.
  what          text not null default 'coffee' check (what in ('coffee', 'drinks_and_food', 'goods')),
  starts_on     date not null,
  ends_on       date not null,
  amount_cents  integer not null check (amount_cents >= 0),   -- without sales tax and shipping
  bags          integer check (bags >= 0),
  typed_by      text not null,
  updated_at    timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366)
);
-- A day is counted once. Typing a week again replaces it instead of adding to it.
create extension if not exists btree_gist;
alter table sales_total add constraint sales_total_no_overlap exclude using gist (
  roastery_id with =, place with =, what with =, daterange(starts_on, ends_on, '[]') with &&);

create table own_customer (             -- people from the shop's own website and card
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  email        citext not null,
  name         text,
  -- Only what the file says they agreed to. We never write to anybody without it.
  may_write    boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (roastery_id, email)
);

create table imported_order (           -- from their Shopify, Square or register file
  id               uuid primary key default gen_random_uuid(),
  roastery_id      uuid not null references roastery (id) on delete cascade,
  place            text not null check (place in ('counter', 'website', 'wholesale')),
  external_id      text not null,
  sold_at          timestamptz not null,
  amount_cents     integer not null,      -- without tax and shipping; negative for a refund
  own_customer_id  uuid references own_customer (id) on delete set null,
  import_job_id    uuid references import_job (id) on delete set null,
  created_at       timestamptz not null default now(),
  -- Uploading the same file twice never counts twice.
  unique (roastery_id, place, external_id)
);
create index imported_order_time_idx on imported_order (roastery_id, sold_at);

create table imported_order_line (
  id                 bigint generated always as identity primary key,
  imported_order_id  uuid not null references imported_order (id) on delete cascade,
  roastery_id        uuid not null references roastery (id) on delete cascade,
  product_id         uuid references product (id) on delete set null,
  name               text not null,
  what               text not null default 'coffee' check (what in ('coffee', 'drinks_and_food', 'goods')),
  grams              integer check (grams > 0),
  quantity           integer not null check (quantity <> 0),
  amount_cents       integer not null
);
create index imported_order_line_order_idx on imported_order_line (imported_order_id);

create table wholesale_customer (
  id                  uuid primary key default gen_random_uuid(),
  roastery_id         uuid not null references roastery (id) on delete cascade,
  name                text not null,
  email               citext,
  -- A café sells the coffee on, so it pays no sales tax here. An office drinks it, so it does (Web 17.5).
  sells_it_on         boolean not null default true,
  -- The proof, Form CRT-61. Without it the state takes the sale for a taxed one. It is renewed every three years.
  resale_certificate  text not null default 'missing' check (resale_certificate in ('missing', 'asked', 'have')),
  certificate_from    date,
  certificate_key     text,
  created_at          timestamptz not null default now(),
  unique (roastery_id, name),
  constraint certificate_has_a_date check (resale_certificate <> 'have' or certificate_from is not null)
);

-- What went to somebody who drinks it, typed once for each return. From 1.2 on the invoices know it.
create table wholesale_taxed (
  wholesale_customer_id  uuid not null references wholesale_customer (id) on delete cascade,
  roastery_id            uuid not null references roastery (id) on delete cascade,
  period_start           date not null,
  amount_cents           integer not null check (amount_cents >= 0),
  typed_by               text not null,
  primary key (wholesale_customer_id, period_start)
);

create table wholesale_invoice (
  id                     uuid primary key default gen_random_uuid(),
  roastery_id            uuid not null references roastery (id) on delete cascade,
  wholesale_customer_id  uuid not null references wholesale_customer (id),
  number                 text not null,
  issued_on              date not null,
  due_on                 date not null,
  amount_cents           integer not null check (amount_cents > 0),
  paid_on                date,
  created_at             timestamptz not null default now(),
  unique (roastery_id, number),
  check (due_on >= issued_on)
);
create index wholesale_invoice_unpaid_idx on wholesale_invoice (roastery_id, due_on) where paid_on is null;

-- One message to a regular who went quiet (Web 15.8), and then 90 days of silence about it. These addresses
-- are closed to our own code, and who said "stop" is closed to the shop. So the message leaves in the request
-- itself, in the owner's name, and this row is what allows it: the database looks at both sides.
create table regular_message (
  id               uuid primary key default gen_random_uuid(),
  roastery_id      uuid not null references roastery (id) on delete cascade,
  own_customer_id  uuid references own_customer (id) on delete cascade,
  user_id          text,                  -- somebody who follows them here
  email_hash       text not null,         -- the same fingerprint as in email_off
  body             text not null check (char_length(body) between 1 and 1000),
  with_usual_order boolean not null default false,   -- a button that puts it in the bag
  sent_by          text not null,
  sent_at          timestamptz not null default now(),
  check ((own_customer_id is null) <> (user_id is null))
);
create index regular_message_once_idx on regular_message (roastery_id, email_hash, sent_at desc);
create function regular_may_hear() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('regular ' || new.roastery_id || new.email_hash, 0));
  new.sent_at := now();
  if not exists (select 1 from own_customer c where c.id = new.own_customer_id and c.may_write)
     and not exists (select 1 from roastery_follow f
                     where f.user_id = new.user_id and f.roastery_id = new.roastery_id) then
    raise exception 'this person never allowed the shop to write' using errcode = 'check_violation';
  end if;
  if exists (select 1 from email_off o where o.email_hash = new.email_hash
             and (o.topic = 'everything' or (o.topic = 'from_roaster' and o.roastery_id = new.roastery_id))) then
    raise exception 'this person said stop' using errcode = 'check_violation';
  end if;
  if exists (select 1 from regular_message m where m.roastery_id = new.roastery_id
             and m.email_hash = new.email_hash and m.sent_at > now() - interval '90 days') then
    raise exception 'one message in 90 days is the most' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger regular_may_hear before insert on regular_message
  for each row execute function regular_may_hear();

-- ---------------------------------------------------------------------------
-- 6. Costs (Web 17.1 to 17.4)
-- ---------------------------------------------------------------------------
-- What each kind does to "kept" is decided in packages/core/src/business/costs.ts (TREATMENT), and a
-- test compares the two lists. Green, bags and postage are counted with each bag that is sold. Sales
-- tax, income tax, the owner's pay and paying back a loan leave the bank and are no cost of the week.

create table receipt (
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  file_key       text not null,
  came_by        text not null check (came_by in ('photo', 'email', 'upload')),
  from_whom      text,
  -- What a computer read from the picture. A person says yes before it counts.
  was_read       jsonb not null default '{}',
  status         text not null default 'waiting' check (status in ('waiting', 'used', 'not_a_cost')),
  keep_until     date not null,           -- seven years, for the tax office
  created_at     timestamptz not null default now()
);
create index receipt_waiting_idx on receipt (roastery_id) where status = 'waiting';
alter table green_purchase add constraint green_purchase_receipt_fkey
  foreign key (receipt_id) references receipt (id) on delete set null;

create table regular_cost (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  name          text not null,
  category      text not null,
  amount_cents  integer not null check (amount_cents > 0),
  every         text not null check (every in ('week', 'month', 'quarter', 'year')),
  next_on       date not null,
  -- A new rent is a new row, so the weeks before it stay as they were. Null: it was always there.
  starts_on     date,
  ended_on      date,
  created_at    timestamptz not null default now()
);
create index regular_cost_running_idx on regular_cost (roastery_id) where ended_on is null;

create table expense (
  id               uuid primary key default gen_random_uuid(),
  roastery_id      uuid not null references roastery (id) on delete cascade,
  paid_on          date not null,
  paid_to          text not null,
  category         text not null,
  amount_cents     integer not null check (amount_cents <> 0),   -- negative: money that came back
  note             text check (char_length(note) <= 500),
  -- A roaster or a grinder: counted bit by bit over the years it lasts. Null counts it at once.
  lasts_years      smallint check (lasts_years between 1 and 30),
  regular_cost_id  uuid references regular_cost (id) on delete set null,
  receipt_id       uuid unique references receipt (id) on delete set null,
  added_by         text not null,
  created_at       timestamptz not null default now()
);
create index expense_roastery_idx on expense (roastery_id, paid_on desc);

alter table regular_cost add constraint regular_cost_category_check check (category in (
  'green', 'bags_labels', 'rent', 'wages', 'power_gas', 'repairs', 'software', 'phone_internet', 'cleaning',
  'accountant', 'insurance', 'license', 'postage', 'equipment', 'marketing', 'other', 'loan_interest',
  'loan_payback', 'owner_pay', 'sales_tax', 'income_tax'));
alter table expense add constraint expense_category_check check (category in (
  'green', 'bags_labels', 'rent', 'wages', 'power_gas', 'repairs', 'software', 'phone_internet', 'cleaning',
  'accountant', 'insurance', 'license', 'postage', 'equipment', 'marketing', 'other', 'loan_interest',
  'loan_payback', 'owner_pay', 'sales_tax', 'income_tax'));

alter table expense add constraint only_things_last check (lasts_years is null or category = 'equipment');

create table payee_memory (             -- "Roaster Parts Co." is always a repair
  roastery_id  uuid not null references roastery (id) on delete cascade,
  paid_to      citext not null,
  category     text not null,
  primary key (roastery_id, paid_to)
);

create table bank_balance (             -- typed on Monday, for the cash plan
  roastery_id   uuid not null references roastery (id) on delete cascade,
  on_date       date not null,
  amount_cents  integer not null,
  typed_by      text not null,
  primary key (roastery_id, on_date)
);

-- ---------------------------------------------------------------------------
-- 7. Tax (Web 17.5 to 17.8). Sums and reminders, never advice, and we file nothing for them.
-- ---------------------------------------------------------------------------

-- Who files the tax on orders from here. In Illinois the shop does, until everything sold through us
-- there reaches a limit (sales_tax_rule.marketplace_from_cents); from then on we do. The order keeps
-- what was true when it was paid, like its commission.
alter table market add column tax_filed_by text not null default 'roastery' check (tax_filed_by in ('roastery', 'eightblocks'));
alter table orders add column tax_filed_by text not null default 'roastery' check (tax_filed_by in ('roastery', 'eightblocks'));
-- The rate this order was taxed at. Rates change on January 1 and July 1, and a refund gives back the old one.
alter table orders add column tax_rate_bps integer check (tax_rate_bps between 0 and 2000);
alter table orders add constraint orders_tax_has_a_rate check (tax_cents = 0 or tax_rate_bps is not null);
-- While the shop files it, we set the tax aside and send it in one sum before it is due. It is a
-- payout of its own, so the weekly one stays the coffee money to the cent.
alter table payout add column kind text not null default 'sales' check (kind in ('sales', 'sales_tax'));
alter table payout drop constraint payout_roastery_id_period_start_key;
alter table payout add constraint payout_once unique (roastery_id, kind, period_start);
insert into account (code, name, kind) values ('sales_tax_for_shops', 'Sales tax set aside for shops', 'liability');

create table sales_tax_rule (           -- ours, one row for a state and a time
  id                     uuid primary key default gen_random_uuid(),
  region                 text not null,
  valid_from             date not null,
  due_day                smallint not null check (due_day between 1 and 28),
  monthly_above_cents    integer not null,
  quarterly_above_cents  integer not null,
  on_time_discount_bps   integer not null default 0,
  on_time_cap_cents      integer not null default 0,
  -- Sold through us in this state, all shops together. Below it the shops file, from it on we do.
  marketplace_from_cents integer not null,
  source_url             text not null,
  checked_on             date not null,
  unique (region, valid_from)
);
insert into sales_tax_rule (region, valid_from, due_day, monthly_above_cents, quarterly_above_cents,
                            on_time_discount_bps, on_time_cap_cents, marketplace_from_cents, source_url, checked_on)
values ('IL', '2026-01-01', 20, 20000, 5000, 175, 100000, 10000000,
        'https://tax.illinois.gov/forms/sales/salesandusetax/st-1-instructions.html', '2026-12-23');

-- Ours: the whole rate of a town, from a day on. Neighbors differ: a town may add 1% of its own on groceries,
-- and most suburbs do. One of us looks it up before the first shop of a town opens, and again on every June 1
-- and December 1 (taxRateOn, townsToLookUp). No row means that no shop opens there.
create table sales_tax_rate (
  id          uuid primary key default gen_random_uuid(),
  region      text not null,
  town        text not null,
  -- groceries: coffee beans. general: drinks, food to eat now, mugs, filters.
  kind        text not null check (kind in ('groceries', 'general')),
  rate_bps    integer not null check (rate_bps between 0 and 2000),
  valid_from  date not null,
  source_url  text not null,
  checked_on  date not null,
  unique (region, town, kind, valid_from)
);
insert into sales_tax_rate (region, town, kind, rate_bps, valid_from, source_url, checked_on) values
  ('IL', 'Chicago', 'groceries', 150, '2026-08-01', 'https://tax.illinois.gov/research/publications/bulletins/fy-2026-34.html', '2026-12-23'),
  ('IL', 'Chicago', 'general',  1050, '2026-08-01', 'https://tax.illinois.gov/research/publications/bulletins/fy-2026-34.html', '2026-12-23');

create table tax_filing (               -- what they told us they filed
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  period_start   date not null,
  period_end     date not null,
  due_on         date not null,
  sheet          jsonb not null,          -- the lines as we showed them that day
  filed_on       date,
  paid_cents     integer check (paid_cents >= 0),
  confirmation   text,
  unique (roastery_id, period_start),
  check (period_end > period_start)
);

create table tax_aside (                -- "I moved $252", and the four payments a year
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  kind          text not null check (kind in ('put_aside', 'paid')),
  on_date       date not null,
  amount_cents  integer not null check (amount_cents > 0),
  for_due_date  date,
  added_by      text not null,
  created_at    timestamptz not null default now()
);
create index tax_aside_roastery_idx on tax_aside (roastery_id, on_date);

create table tax_year (                 -- the folder for the accountant, and what only the owner knows
  roastery_id       uuid not null references roastery (id) on delete cascade,
  year              smallint not null check (year between 2020 and 2100),
  tax_paid_cents    integer check (tax_paid_cents >= 0),   -- for "the safe amount" of the next year
  miles             integer check (miles >= 0),
  home_office_sqft  integer check (home_office_sqft >= 0),
  sent_at           timestamptz,
  primary key (roastery_id, year)
);

-- ---------------------------------------------------------------------------
-- 8. Looking ahead (Web 16.2, 16.3, 16.13) and notes (Web 15.2, 15.10, 15.11)
-- ---------------------------------------------------------------------------

create table plan_event (               -- a market, a holiday, a new café
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  name         text not null,
  starts_on    date not null,
  ends_on      date,
  again        text not null default 'once' check (again in ('once', 'every_week', 'every_month', 'every_year')),
  extra_bags   integer not null default 0,
  product_id   uuid references product (id) on delete set null,  -- null: the usual mix
  added_by     text not null,
  created_at   timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index plan_event_roastery_idx on plan_event (roastery_id, starts_on);

create table calendar_feed (            -- "Put it in my calendar": dates and names, never an amount
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  user_id      text not null,
  token_hash   text not null unique,
  created_at   timestamptz not null default now(),
  revoked_at   timestamptz
);

create table timeline_note (            -- "Rain all Saturday"
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  on_date      date not null,
  about        text not null check (about in ('weather', 'price', 'event', 'holiday', 'broken', 'other')),
  body         text not null check (char_length(body) between 1 and 500),
  every_year   boolean not null default false,
  added_by     text not null,
  created_at   timestamptz not null default now()
);
create index timeline_note_roastery_idx on timeline_note (roastery_id, on_date desc);

create table goal (                     -- one at a time
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  amount_cents  integer not null check (amount_cents > 0),   -- kept in a week
  by_date       date not null,
  created_at    timestamptz not null default now(),
  ended_at      timestamptz
);
create unique index goal_open_idx on goal (roastery_id) where ended_at is null;

create table month_note (               -- two notes at the end of a month, shown next to the following one
  roastery_id  uuid not null references roastery (id) on delete cascade,
  month        date not null check (extract(day from month) = 1),
  went_well    text check (char_length(went_well) <= 1000),
  to_change    text check (char_length(to_change) <= 1000),
  updated_at   timestamptz not null default now(),
  primary key (roastery_id, month)
);

-- ---------------------------------------------------------------------------
-- 9. The Monday review (Web 15.1, 5.59)
-- ---------------------------------------------------------------------------
-- The numbers are kept as they were shown. A late file makes a new edition instead of quietly
-- changing what the owner read, and the page says that it changed.

create table weekly_review (
  roastery_id    uuid not null references roastery (id) on delete cascade,
  week_start     date not null check (extract(isodow from week_start) = 1),
  edition        smallint not null default 1 check (edition > 0),
  numbers        jsonb not null,
  missing        text[] not null default '{}',     -- places without a number: "at least $480"
  prepared_at    timestamptz not null default now(),
  opened_at      timestamptz,
  finished_at    timestamptz,
  primary key (roastery_id, week_start, edition)
);

create table review_step (              -- "Three things for this week"
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  week_start   date not null,
  -- The same names as STEPS in packages/core/src/business/steps.ts. A test compares them.
  kind         text not null constraint review_step_kind_check check (kind in (
                 'order_green', 'sales_tax', 'income_tax', 'tax_rate', 'license', 'page_date', 'cash_tight',
                 'renewal', 'season', 'batch_loss', 'problem_pattern', 'quiet_regulars', 'raise_price', 'menu_order',
                 'two_pound', 'coffee_set', 'bill_jumped', 'make_it_exact')),
  about        text not null default '',  -- which coffee or bill, so two coffees to order are two things
  due_on       date,                      -- the last day it helps. Empty for a tip
  detail       jsonb not null,
  worth_cents  integer,                   -- what it brings or saves, when we can say
  answer       text check (answer in ('done', 'not_now', 'gone')),
  answered_at  timestamptz,
  show_again_on date,                     -- "Not now" waits four weeks, "Remind me in June" waits until June
  unique (roastery_id, week_start, kind, about)
);

-- ===========================================================================
-- 10. SECURITY
-- ===========================================================================

-- Problems: our side handles them, the shop and the customer read their part.
do $$
declare t text;
begin
  foreach t in array array['shop_question','batch_stop','batch_stop_order','batch_stop_step','carrier_claim','saved_answer',
                           'taste_answer','sales_tax_rule','sales_tax_rate']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_system', t);
    execute format('create policy system_all on %I for all to eb_system using (true) with check (true)', t);
  end loop;
end $$;

grant select (order_item_id, product_id, roasted_on, first_answer_at, roastery_agreed_at, roastery_photo_keys) on problem_report to eb_app;
-- Who disliked a coffee, and what happened with somebody's card, is not the shop's business.
drop policy team_read on problem_report;
create policy team_read on problem_report for select to eb_app
  using (reason not in ('not_my_taste', 'charged_twice', 'refund_missing', 'discount_missing')
         and exists (select 1 from orders o where o.id = order_id
                     and o.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));

grant select on shop_question, batch_stop_order to eb_app;
grant select (id, roastery_id, product_id, roasted_on, batch_numbers, kind, stopped_by, message, stopped_at, told_at,
              choose_by, reopened_at) on batch_stop to eb_app;
create policy team_read on shop_question for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
-- If nobody should drink it, everybody may know. If it only came out too dark, the people who
-- bought it know, and nobody is punished in public for being honest.
create policy bought_or_unsafe on batch_stop for select to eb_app
  using (told_at is not null
         and (kind = 'safety' or exists (select 1 from batch_stop_order b where b.batch_stop_id = batch_stop.id)));
create policy team_read on batch_stop for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy via_order on batch_stop_order for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id));

-- What the shop still has to do after a stop. Whoever did it ticks it, in their own name.
grant select, insert, update, delete on batch_stop_step to eb_app;
create policy team_read on batch_stop_step for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy team_tick on batch_stop_step for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (done_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

grant select on sales_tax_rule, sales_tax_rate to eb_app, eb_numbers;
create policy public_read on sales_tax_rule for select to eb_app, eb_numbers using (true);
create policy public_read on sales_tax_rate for select to eb_app, eb_numbers using (true);

-- Totals of the taste question. Under five answers one could guess who said what.
create function app_taste_totals(shop uuid)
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
      and shop = any (app_roastery_ids('staff') || app_roastery_ids('numbers'))
    group by a.product_id
    having count(*) >= 5
  $$;
revoke all on function app_taste_totals(uuid) from public;
grant execute on function app_taste_totals(uuid) to eb_app;

-- Numbers: read by owner, manager and accountant (and by us while the owner lets us), changed by
-- owner and manager. eb_system is missing on purpose.
do $$
declare t text;
begin
  foreach t in array array[
    'numbers_setting','place_rate','supplier','bag_cost','coffee_loss','green_purchase','sales_total','imported_order',
    'imported_order_line','wholesale_customer','wholesale_taxed','wholesale_invoice','receipt','regular_cost','expense','payee_memory',
    'bank_balance','tax_filing','tax_aside','tax_year','plan_event','calendar_feed','timeline_note','goal','month_note',
    'review_step']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_app', t);
    execute format('grant select on %I to eb_numbers', t);
    execute format('create policy numbers_read on %I for select to eb_app
      using (roastery_id = any ((select app_roastery_ids(''numbers''))::uuid[]))', t);
    execute format('create policy manager_write on %I for all to eb_app
      using (roastery_id = any ((select app_roastery_ids(''manager''))::uuid[]))
      with check (roastery_id = any ((select app_roastery_ids(''manager''))::uuid[]))', t);
    execute format('create policy job_read on %I for select to eb_numbers using (true)', t);
  end loop;
end $$;

-- What the nightly job writes: the review, its three things, and a loss that comes from the scale.
grant insert, update on review_step, coffee_loss to eb_numbers;
create policy job_insert on review_step for insert to eb_numbers with check (true);
create policy job_update on review_step for update to eb_numbers using (true) with check (true);
create policy job_insert on coffee_loss for insert to eb_numbers with check (comes_from = 'weighed');
create policy job_update on coffee_loss for update to eb_numbers
  using (comes_from <> 'typed') with check (comes_from = 'weighed');   -- a typed number is the owner's

-- An invoice forwarded to costs.eightblocks.market waits here until a person says yes.
grant insert on receipt to eb_numbers;
create policy job_insert on receipt for insert to eb_numbers
  with check (came_by = 'email' and status = 'waiting');

alter table weekly_review enable row level security;
grant select, update (opened_at, finished_at) on weekly_review to eb_app;
grant select, insert on weekly_review to eb_numbers;
create policy review_read on weekly_review for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('review'))::uuid[]));
create policy manager_marks on weekly_review for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on weekly_review for select to eb_numbers using (true);
create policy job_insert on weekly_review for insert to eb_numbers with check (true);

-- The review and the message about it are written in one step. The message says which roastery and
-- which day, never an amount: our own code reads the outbox and must not learn one from it.
create function only_ids_and_dates(payload jsonb) returns boolean
  language sql immutable
  as $$
    select payload ? 'roastery_id' and not exists (
      select 1 from jsonb_each(payload) e
      where jsonb_typeof(e.value) <> 'string'
         or e.value #>> '{}' !~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9]{4}-[0-9]{2}-[0-9]{2})$')
  $$;
grant insert (kind, payload, available_at) on outbox to eb_numbers;
create policy job_insert on outbox for insert to eb_numbers
  with check (kind in ('week_ready', 'month_ready', 'number_missing', 'order_green', 'tax_date', 'batch_loss', 'cash_low')
              and only_ids_and_dates(payload));

-- Green, blends, batches and counts are used at the roaster, so staff see them, without a price.
do $$
declare t text;
begin
  foreach t in array array['green_lot','coffee_made_of','green_count','roasted_count','roast_batch','own_problem',
                           'coffee_not_sold'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_app', t);
    execute format('grant select on %I to eb_numbers', t);
    execute format('create policy team_read on %I for select to eb_app
      using (roastery_id = any ((select app_roastery_ids(''staff''))::uuid[])
             or roastery_id = any ((select app_roastery_ids(''numbers''))::uuid[]))', t);
    execute format('create policy manager_write on %I for all to eb_app
      using (roastery_id = any ((select app_roastery_ids(''manager''))::uuid[]))
      with check (roastery_id = any ((select app_roastery_ids(''manager''))::uuid[]))', t);
    execute format('create policy job_read on %I for select to eb_numbers using (true)', t);
  end loop;
end $$;
create policy staff_weigh on roast_batch for insert to eb_app
  with check (weighed_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy staff_correct on roast_batch for update to eb_app
  using (weighed_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (weighed_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy staff_count on green_count for insert to eb_app
  with check (counted_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy staff_count on roasted_count for insert to eb_app
  with check (counted_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy staff_add on own_problem for insert to eb_app
  with check (added_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy staff_add on coffee_not_sold for insert to eb_app
  with check (added_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

-- The shop's own customers: the owner's list. An accountant and our side do not see it.
do $$
declare t text;
begin
  foreach t in array array['own_customer','regular_message'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_app', t);
    execute format('create policy manager_all on %I for all to eb_app
      using (roastery_id = any ((select app_roastery_ids(''manager''))::uuid[]))
      with check (roastery_id = any ((select app_roastery_ids(''manager''))::uuid[]))', t);
  end loop;
end $$;
revoke update, delete on regular_message from eb_app;    -- what was sent was sent, and the 90 days count

-- A row cannot name another shop's coffee, lot or customer. The policies above check roastery_id;
-- this checks that the thing it points at belongs to the same roastery.
create function same_roastery() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  link  text;
  ref   text;
  theirs uuid;
begin
  foreach link in array tg_argv loop
    ref := to_jsonb(new) ->> split_part(link, ':', 1);
    if ref is not null then
      if split_part(link, ':', 2) = 'product_variant' then
        select p.roastery_id into theirs from product_variant v join product p on p.id = v.product_id where v.id = ref::uuid;
      else
        execute format('select roastery_id from %I where id = $1', split_part(link, ':', 2)) into theirs using ref::uuid;
      end if;
      if theirs is distinct from new.roastery_id then
        raise exception '% belongs to another roastery', split_part(link, ':', 1) using errcode = 'insufficient_privilege';
      end if;
    end if;
  end loop;
  return new;
end $$;

create trigger same_roastery before insert or update on green_lot
  for each row execute function same_roastery('supplier_id:supplier');
create trigger same_roastery before insert or update on coffee_made_of
  for each row execute function same_roastery('product_id:product', 'green_lot_id:green_lot');
create trigger same_roastery before insert or update on bag_cost
  for each row execute function same_roastery('product_variant_id:product_variant');
create trigger same_roastery before insert or update on coffee_loss
  for each row execute function same_roastery('product_id:product');
create trigger same_roastery before insert or update on green_purchase
  for each row execute function same_roastery('green_lot_id:green_lot', 'receipt_id:receipt');
create trigger same_roastery before insert or update on green_count
  for each row execute function same_roastery('green_lot_id:green_lot');
create trigger same_roastery before insert or update on roasted_count
  for each row execute function same_roastery('product_variant_id:product_variant');
create trigger same_roastery before insert or update on roast_batch
  for each row execute function same_roastery('product_id:product', 'roast_id:roast');
create trigger same_roastery before insert or update on imported_order
  for each row execute function same_roastery('own_customer_id:own_customer');
create trigger same_roastery before insert or update on imported_order_line
  for each row execute function same_roastery('imported_order_id:imported_order', 'product_id:product');
create trigger same_roastery before insert or update on wholesale_taxed
  for each row execute function same_roastery('wholesale_customer_id:wholesale_customer');
create trigger same_roastery before insert or update on wholesale_invoice
  for each row execute function same_roastery('wholesale_customer_id:wholesale_customer');
create trigger same_roastery before insert or update on expense
  for each row execute function same_roastery('regular_cost_id:regular_cost', 'receipt_id:receipt');
create trigger same_roastery before insert or update on plan_event
  for each row execute function same_roastery('product_id:product');
create trigger same_roastery before insert or update on coffee_not_sold
  for each row execute function same_roastery('product_id:product');
create trigger same_roastery before insert or update on own_problem
  for each row execute function same_roastery('product_id:product');
create trigger same_roastery before insert or update on batch_stop_step
  for each row execute function same_roastery('batch_stop_id:batch_stop');
create trigger same_roastery before insert or update on regular_message
  for each row execute function same_roastery('own_customer_id:own_customer');

-- What the job needs from the shop side: amounts and dates, no name, no address, no email.
do $$
declare t text;
begin
  foreach t in array array['market','roastery','product','product_variant','product_roast_day','product_set_item',
                           'roast','roast_schedule','closure','roast_extra_line','roaster_machine','order_item','order_transfer','payout',
                           'roastery_alert','price_change','problem_report','refund','shipment']
  loop
    execute format('create policy job_read on %I for select to eb_numbers using (true)', t);
  end loop;
end $$;
create policy job_read on orders for select to eb_numbers using (not is_test);
grant select on market, product, product_variant, product_roast_day, product_set_item, roast, roast_schedule,
                closure, roast_extra_line, roaster_machine, order_item, roastery_alert, price_change to eb_numbers;
grant select (id, market_id, slug, name, status, timezone, accepts_orders, created_at) on roastery to eb_numbers;
grant select (id, checkout_id, roastery_id, user_id, part, number, status, fulfillment, roast_id, roast_date, subtotal_cents,
              shipping_cents, tax_cents, discount_cents, total_cents, acquisition, order_seq, fee_bps, fee_cents,
              tax_filed_by, tax_rate_bps, placed_at, ready_at, fulfilled_at, created_at, replaces_order_id, new_bag_on)
  on orders to eb_numbers;
grant select (order_id, roastery_id, payout_id, amount_cents, card_fee_cents, released_at) on order_transfer to eb_numbers;
grant select (id, roastery_id, kind, period_start, period_end, amount_cents, status, arrives_on) on payout to eb_numbers;
grant select (id, order_id, reason, bags, amount_cents, status, cost_on, product_id, roasted_on, created_at)
  on problem_report to eb_numbers;
grant select (id, order_id, amount_cents, reason, status, created_at, undoes_sale, coffee_cents, tax_cents,
              fee_back_cents, card_fee_back_cents) on refund to eb_numbers;
grant select (id, order_id, postage_cents, postage_paid_by, status, created_at) on shipment to eb_numbers;

grant select (kind) on payout to eb_app;
grant select (tax_filed_by, tax_rate_bps) on orders to eb_app;

-- An accountant, and we while we are let in, need the amounts of our orders and must not see the
-- people. So they get these three lists instead of a right on orders. Which day counts depends on the
-- question: the review and the statement take the day the shop's money was released ('handed_over':
-- given to the customer, first scan of the box, or day 7), the state's form the day it was paid ('paid').
-- A new bag is no sale to a customer, so it is not on the state's form. In the review it counts as what
-- the shop gets for it: a sale to us at its price, or, after its own mistake, commission that comes back.
create function app_order_day(by_day text, paid timestamptz, released timestamptz, zone text) returns date
  language sql stable
  as $$
    select case by_day when 'paid' then (paid at time zone zone)::date
                       when 'handed_over' then (released at time zone zone)::date end
  $$;

create function app_order_amounts(shop uuid, since date, until date, by_day text default 'handed_over')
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
      and shop = any (app_roastery_ids('numbers'))
      and app_order_day(by_day, o.placed_at, t.released_at, r.timezone) between since and until
  $$;

create function app_order_bags(shop uuid, since date, until date, by_day text default 'handed_over')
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
      and shop = any (app_roastery_ids('numbers'))
      and app_order_day(by_day, o.placed_at, t.released_at, r.timezone) between since and until
  $$;

-- Sales that were undone, on the day of the refund, whenever the coffee was sold. For the review
-- only when it had been handed over: an order cancelled before that was never counted there.
create function app_order_refunds(shop uuid, since date, until date, by_day text default 'handed_over')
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
      and shop = any (app_roastery_ids('numbers'))
      and (by_day = 'paid' or f.created_at >= t.released_at)
      and (f.created_at at time zone r.timezone)::date between since and until
  $$;
revoke all on function app_order_amounts(uuid, date, date, text), app_order_bags(uuid, date, date, text),
                       app_order_refunds(uuid, date, date, text),
                       app_order_day(text, timestamptz, timestamptz, text) from public;
grant execute on function app_order_amounts(uuid, date, date, text), app_order_bags(uuid, date, date, text),
                          app_order_refunds(uuid, date, date, text) to eb_app;

create policy numbers_read on payout for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy numbers_read on order_transfer for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
-- The names of coffees, also of drafts and old ones, so a list of sales can be read.
create policy numbers_read on product for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
