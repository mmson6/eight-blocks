-- 0006_app_and_version_1_1.sql
-- What the phone app and versions 1.1 and 1.2 need. Safe to ship early: nothing reads it until
-- the screens exist. Wholesale (Web group 13) is not here yet on purpose.

create table device (                    -- App 1.13, 8.17, 8.21, 9.4
  id                  uuid primary key default gen_random_uuid(),
  user_id             text,
  platform            text not null check (platform in ('ios', 'android')),
  push_token          text unique,
  live_activity_token text,
  app_version         text not null,
  push_allowed        boolean not null default false,
  last_seen_at        timestamptz not null default now(),
  created_at          timestamptz not null default now()
);
create index device_user_idx on device (user_id) where user_id is not null;

create table taste_profile (             -- App 1.8 to 1.11, 8.8
  user_id        text primary key,
  flavor_family  text check (flavor_family in ('fruity_bright', 'chocolate_nutty', 'bold_dark')),
  brew_method    text check (brew_method in ('pour_over', 'espresso', 'french_press', 'cold_brew')),
  bag_lasts_days integer check (bag_lasts_days between 1 and 120), -- their answer (App 1.10). What App 8.8 shows is daysPerBag()
  with_milk      boolean,
  updated_at     timestamptz not null default now()
);

-- "Suggestions from my orders" (App 8.22). Off means that Today and Shop sort by the taste answers only.
alter table customer_profile
  add column suggest_from_orders boolean not null default true;

create table shelf_bag (                 -- App group 6
  id               uuid primary key default gen_random_uuid(),
  user_id          text not null,
  order_item_id    uuid references order_item (id),
  product_id       uuid references product (id),
  coffee_name      text not null,
  roaster_name     text not null,
  roasted_on       date not null,
  grams            integer not null check (grams > 0),
  cups_left        numeric(5,1) not null check (cups_left >= 0), -- starts at cupsIn(grams), goes down every night (afterADay) and with the brew timer; a tap on + or − is always right
  runs_out_on      date,            -- whenGone(): the oldest roast goes first
  state            text not null default 'open' check (state in ('open', 'frozen', 'finished', 'given_away')),
  would_buy_again  boolean,
  note             text check (char_length(note) <= 500),
  finished_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index shelf_bag_user_idx on shelf_bag (user_id, state);

create table brew_log (
  id            uuid primary key default gen_random_uuid(),
  shelf_bag_id  uuid not null references shelf_bag (id) on delete cascade,
  user_id       text not null,
  method        text not null,
  coffee_g      numeric(5,1) not null check (coffee_g > 0),
  water_g       integer not null check (water_g > 0),
  seconds       integer check (seconds > 0),
  verdict       text check (verdict in ('sour', 'right', 'bitter')),
  note          text,
  created_at    timestamptz not null default now()
);

-- Points: written when the customer has the coffee, taken back with a refund, returned when
-- an order that used them is refunded. Still append-only.
alter table points_ledger drop constraint points_ledger_reason_check;
alter table points_ledger add constraint points_ledger_reason_check
  check (reason in ('earn', 'redeem', 'expire', 'adjust', 'take_back', 'give_back', 'invite'));

-- Nobody spends points twice. For each person one purchase waits for the other. A refund may still take
-- points back that are gone already: then the balance is below zero until the next ones arrive.
create function points_are_there() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('points ' || new.user_id, 0));
  if (select coalesce(sum(l.delta), 0) from points_ledger l where l.user_id = new.user_id) + new.delta < 0 then
    raise exception 'Not enough points' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger points_are_there before insert on points_ledger
  for each row when (new.reason = 'redeem') execute function points_are_there();
create unique index points_policy_start_idx on points_policy (effective_from);
-- An order brings points once and takes them once. They are written ten minutes after the bag was handed
-- over, when nobody can undo that any more. A part refund can take back or give back more than once.
create unique index points_once_for_an_order_idx on points_ledger (order_id, reason)
  where reason in ('earn', 'redeem');

create table subscription (              -- App group 7, Web 12.6 and 12.7
  id                  uuid primary key default gen_random_uuid(),
  user_id             text not null,
  roastery_id         uuid not null references roastery (id),
  product_variant_id  uuid not null references product_variant (id),
  quantity            integer not null check (quantity between 1 and 20),
  grind               text not null default 'whole_bean',
  every_weeks         integer not null check (every_weeks in (1, 2, 4)),
  fulfillment         text not null check (fulfillment in ('pickup', 'shipping')),
  address_id          uuid references saved_address (id),
  payment_method_ref  text not null,
  status              text not null default 'active' check (status in ('active', 'paused', 'stopped')),
  paused_until        date,
  agreed_terms        jsonb not null,      -- price, rhythm, how to stop, exactly as shown
  agreed_at           timestamptz not null default now(),
  stopped_at          timestamptz,
  check (fulfillment <> 'shipping' or address_id is not null)
);
create index subscription_user_idx on subscription (user_id);
-- "Start" pressed twice starts one regular order. Two bags each time are a quantity of 2.
create unique index subscription_once_idx
  on subscription (user_id, product_variant_id, grind, fulfillment, address_id) nulls not distinct
  where status <> 'stopped';

create table subscription_turn (         -- one planned delivery
  id               uuid primary key default gen_random_uuid(),
  subscription_id  uuid not null references subscription (id) on delete cascade,
  roast_on         date not null,
  charge_at        timestamptz not null,
  status           text not null default 'planned' check (status in (
                     'planned', 'skipped', 'charged', 'card_failed', 'sold_out')),
  told_at          timestamptz,            -- the 12-hour message
  order_id         uuid references orders (id),
  unique (subscription_id, roast_on)
);
create index subscription_turn_due_idx on subscription_turn (charge_at) where status = 'planned';

-- A gift may wait until the friend says where it goes. Any other box needs its address from the start,
-- and nothing leaves without one.
alter table orders add column waits_for_address boolean not null default false;
alter table orders drop constraint orders_check;
alter table orders add constraint ship_to_known
  check (fulfillment <> 'shipping' or ship_to is not null or waits_for_address);
alter table orders add constraint no_box_without_address
  check (not waits_for_address or status not in ('shipped', 'fulfilled'));

create table gift (                      -- Web 12.9 and 12.12, App 8.10
  order_id      uuid primary key references orders (id),
  from_name     text not null,
  to_name       text not null,
  to_email      citext,                  -- may stay empty when the giver typed the address
  message       text check (char_length(message) <= 200),   -- on a card in the box, which shows no price
  -- When the friend says where it goes and how it is ground: a link, and two days that count.
  token_hash    text unique,
  answer_by     timestamptz,             -- orders for the roast close. After that it waits for the next one
  give_up_at    timestamptz,             -- 14 days after paying. After that the giver gets the money back
  answered_at   timestamptz,
  constraint gift_link_is_whole
    check ((token_hash is null) = (answer_by is null) and (token_hash is null) = (give_up_at is null)),
  constraint gift_link_needs_email check (token_hash is null or to_email is not null)
);

-- A few words to everybody who follows a shop (Web 13.2). Two in 30 days at most, so people keep reading them.
create table announcement (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  about        text not null check (about in ('new_coffee', 'just_roasted', 'closed_days')),
  product_id   uuid references product (id) on delete set null,
  body         text not null check (char_length(body) between 1 and 400),
  written_by   text not null,
  sent_at      timestamptz not null default now(),
  sent_to      integer check (sent_to >= 0)      -- how many people, filled in by the job that sends it
);
create index announcement_roastery_idx on announcement (roastery_id, sent_at desc);
create function two_a_month() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('announcement ' || new.roastery_id, 0));
  new.sent_at := now();
  if (select count(*) from announcement a
      where a.roastery_id = new.roastery_id and a.sent_at > now() - interval '30 days') >= 2 then
    raise exception 'two announcements in 30 days are the most' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger two_a_month before insert on announcement
  for each row execute function two_a_month();

create table invite_code (
  code        text primary key,
  user_id     text not null unique,
  created_at  timestamptz not null default now()
);
create table invite_use (
  id             uuid primary key default gen_random_uuid(),
  code           text not null references invite_code (code),
  friend_user_id text not null unique,     -- one invite per person, ever
  rewarded_at    timestamptz,              -- when the friend has the first coffee
  created_at     timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['device','taste_profile','shelf_bag','brew_log','subscription','subscription_turn',
                           'gift','announcement','invite_code','invite_use']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to hb_system', t);
    execute format('create policy system_all on %I for all to hb_system using (true) with check (true)', t);
  end loop;
end $$;

grant select (id, user_id, platform, app_version, push_allowed, last_seen_at) on device to hb_app;
create policy own_read on device for select to hb_app using (user_id = (select app_user_id()));

grant select, insert, update, delete on taste_profile, shelf_bag, brew_log to hb_app;
create policy own_all on taste_profile for all to hb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));
create policy own_all on shelf_bag for all to hb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));
create policy own_all on brew_log for all to hb_app
  using (user_id = (select app_user_id()))
  with check (user_id = (select app_user_id())
              and exists (select 1 from shelf_bag s where s.id = shelf_bag_id));

-- Reading only. Starting, changing and stopping goes through the server, because it touches money.
grant select (id, user_id, roastery_id, product_variant_id, quantity, grind, every_weeks, fulfillment, address_id,
              status, paused_until, agreed_terms, agreed_at, stopped_at) on subscription to hb_app;
create policy own_read on subscription for select to hb_app using (user_id = (select app_user_id()));
grant select on subscription_turn to hb_app;
create policy via_subscription on subscription_turn for select to hb_app
  using (exists (select 1 from subscription s where s.id = subscription_id));

grant select on invite_code to hb_app;
create policy own_read on invite_code for select to hb_app using (user_id = (select app_user_id()));

-- Owner and manager write the news. Nobody changes a word that went out.
grant select, insert (roastery_id, about, product_id, body, written_by) on announcement to hb_app;
create policy manager_read on announcement for select to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_insert on announcement for insert to hb_app
  with check (written_by = (select app_user_id())
              and roastery_id = any ((select app_roastery_ids('manager'))::uuid[])
              and (product_id is null or exists (select 1 from product p where p.id = product_id
                                                 and p.roastery_id = announcement.roastery_id)));

-- hb_app gets nothing on: gift, invite_use.
