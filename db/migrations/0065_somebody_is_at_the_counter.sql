-- Between the customer and the shop (docs/decisions/0038): somebody stands at the counter, a new time for a bag that is late, other hours
-- on one day, a friend who picks up, and the order on the lock screen of a phone.

-- ---- Somebody is at the counter ---------------------------------------------------------------------------------------------------

-- "I am here" rings in the shop (App C.2 to C.13). All orders of one person at one shop are one ring. Nothing of it stays over night: a row
-- goes with the day, and only `arrival_day` counts how often it rang and how fast somebody answered.
create table arrival (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  -- Their account, or the payment of a guest.
  person       text not null,
  -- counter: they are here. not_found: they are still here, and nobody finds the bag. door: the shop should be open, and is not.
  kind         text not null check (kind in ('counter', 'not_found', 'door')),
  -- When it rang last, and each time that it rang. One order rings three times in an hour and not more.
  rang_at      timestamptz not null,
  rings_at     timestamptz[] not null check (cardinality(rings_at) between 1 and 60),
  -- Somebody in the shop has tapped: "One minute", "We open in 5 minutes".
  seen_at      timestamptz,
  seen_by      text,
  opens_at     timestamptz,
  ended_at     timestamptz,
  -- done: they have the coffee. not_here: "Not here yet". closed: the shop stays closed today. over: twenty minutes, or the day.
  ended_how    text check (ended_how in ('done', 'not_here', 'closed', 'over')),
  constraint arrival_ends_somehow check ((ended_at is null) = (ended_how is null)),
  constraint arrival_was_seen_by_somebody check ((seen_at is null) = (seen_by is null))
);
-- One at a time for each person at each shop.
create unique index arrival_open_idx on arrival (roastery_id, person) where ended_at is null;
create index arrival_old_idx on arrival (rang_at);
create table arrival_order (
  arrival_id  uuid not null references arrival (id) on delete cascade,
  order_id    uuid not null references orders (id) on delete cascade,
  primary key (arrival_id, order_id)
);
create index arrival_order_order_idx on arrival_order (order_id);
create table arrival_day (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  day          date not null,
  rings        integer not null default 0 check (rings >= 0),
  -- So many of them somebody has answered, and this many seconds it took all in all.
  answered     integer not null default 0 check (answered >= 0),
  seconds      integer not null default 0 check (seconds >= 0),
  -- In a row until now without an answer. After three the owner hears of it, once a day.
  silent       integer not null default 0 check (silent >= 0),
  primary key (roastery_id, day)
);

alter table roastery
  -- A shop can switch it off, for example because people take their bags from an open shelf.
  add column rings_here   boolean not null default true,
  -- They roast after closing, so we ask "Did you roast today?" at nine and not at six.
  add column roasts_late  boolean not null default false,
  -- When the mail usually comes, in minutes after midnight. The app asks once.
  add column mail_comes_at smallint check (mail_comes_at between 0 and 1439);

-- ---- A new time, and a question put off -------------------------------------------------------------------------------------------

-- The shop needs longer, and has said until when (App C.9). It takes the place of the hour of the roast.
grant select (rings_here, roasts_late, mail_comes_at), update (rings_here, mail_comes_at) on roastery to eb_app;
alter table orders add column ready_by timestamptz;
grant select (ready_by) on orders to eb_app;
-- "Later tonight": then we ask once more.
alter table roast add column ask_again_at timestamptz;
grant select (ask_again_at) on roast to eb_app;

-- ---- Other hours on one day -------------------------------------------------------------------------------------------------------

-- Closes earlier, opens later, does not open, or only has a sentence for this day. `opens` and `closes` null: as always.
create table other_day (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  day          date not null,
  is_closed    boolean not null default false,
  opens        smallint check (opens between 0 and 1439),
  closes       smallint check (closes between 1 and 1440),
  note         text check (char_length(note) between 1 and 200),
  set_by       text not null,
  set_at       timestamptz not null,
  primary key (roastery_id, day),
  constraint other_day_says_something check (is_closed or opens is not null or closes is not null or note is not null),
  constraint other_day_closed_has_no_hours check (not is_closed or (opens is null and closes is null)),
  constraint other_day_opens_before_it_closes check (opens is null or closes is null or opens < closes)
);

-- ---- Somebody else picks it up ----------------------------------------------------------------------------------------------------

-- The page of a friend (App C.8). Whoever has the link sees the name, the bag and the code, until it is picked up or the customer ends it.
create table friend_pickup (
  order_id    uuid primary key references orders (id) on delete cascade,
  token_hash  text not null unique,
  -- null: the customer took the link along and sent it themselves.
  email       text check (char_length(email) <= 200),
  created_at  timestamptz not null,
  ended_at    timestamptz
);

-- ---- The order on the lock screen -------------------------------------------------------------------------------------------------

-- A phone that paid without an account. It hears about that payment, and about nothing else.
create table guest_phone (
  id           uuid primary key default gen_random_uuid(),
  checkout_id  uuid not null references checkout (id) on delete cascade,
  platform     text not null check (platform in ('ios', 'android')),
  push_token   text not null,
  -- An iPhone gives a second address, with which an order appears on its lock screen by itself.
  live_token   text,
  last_seen_at timestamptz not null,
  created_at   timestamptz not null,
  unique (checkout_id, push_token)
);
alter table device add column live_token text;
-- One of our widgets stands on its screen. Our server wakes it without a sound when something changes.
alter table device add column has_widget boolean not null default false;

-- What stands on a lock screen now. An iPhone gives each of them an address of its own. "Not today" and the hand-over end it.
create table live_order (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references orders (id) on delete cascade,
  day         date not null,
  platform    text not null check (platform in ('ios', 'android')),
  -- The phone: a sign-in, or a phone without an account.
  device_id       uuid references device (id) on delete cascade,
  guest_phone_id  uuid references guest_phone (id) on delete cascade,
  -- null: it has begun, and the phone has not told us the address yet.
  token       text,
  -- A print of what we sent last. The same words again are not sent. null: it has not begun yet.
  said        text,
  -- At this moment it says something else, or Apple takes it away. Then our server looks once more.
  turns_at    timestamptz,
  created_at  timestamptz not null,
  ended_at    timestamptz,
  ended_how   text check (ended_how in ('not_today', 'done', 'day_over', 'stopped', 'gone')),
  -- Of a phone that does not show our notices we only know the address of the card itself.
  constraint live_order_is_on_one_phone
    check (num_nonnulls(device_id, guest_phone_id) = 1 or (num_nonnulls(device_id, guest_phone_id) = 0 and token is not null)),
  constraint live_order_ends_somehow check ((ended_at is null) = (ended_how is null))
);
create unique index live_order_device_idx on live_order (order_id, day, device_id) where device_id is not null;
create unique index live_order_guest_idx on live_order (order_id, day, guest_phone_id) where guest_phone_id is not null;
create unique index live_order_token_idx on live_order (token) where token is not null and ended_at is null;
create index live_order_open_idx on live_order (order_id) where ended_at is null;
create index live_order_turns_idx on live_order (turns_at) where ended_at is null;

-- ---- Who may read and write -------------------------------------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['arrival', 'arrival_order', 'arrival_day', 'other_day', 'friend_pickup', 'guest_phone', 'live_order'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_system', t);
    execute format('create policy system_all on %I for all to eb_system using (true) with check (true)', t);
  end loop;
end $$;

-- Wherever the hours of a shop are read, this is read, too. Everybody on the shift can write it.
grant select, insert, update, delete on other_day to eb_app;
create policy public_read on other_day for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy team_write on other_day for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
grant select on other_day to eb_numbers;
create policy job_read on other_day for select to eb_numbers using (true);

-- ---- Steps of an order ------------------------------------------------------------------------------------------------------------

alter table order_event drop constraint order_event_kind_check;
alter table order_event add constraint order_event_kind_check check (kind in (
  'placed', 'scheduled', 'changed', 'moved', 'roasted', 'ready', 'hold_extended', 'handed_over', 'label_printed', 'label_cancelled',
  'second_box', 'shipped', 'late', 'returned', 'reshipped', 'delivered', 'expired', 'cancelled', 'refunded', 'problem_reported',
  'problem_decided', 'customer_notified', 'undone', 'shop_asked', 'shop_answered', 'batch_stopped', 'batch_choice',
  -- "I have my coffee", a new time, "One minute", and what became of a bag at the counter.
  'got_it', 'new_time', 'counter'));
-- Nobody saw it: the count before closing says that the bag is gone.
alter table order_event drop constraint order_event_proof_check;
alter table order_event add constraint order_event_proof_check check (proof in ('name', 'code', 'qr', 'count'));

create or replace function order_step_is_possible() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  by_the_roastery constant text[] := array[
    'placed>roasted', 'scheduled>roasted', 'roasted>scheduled', 'scheduled>placed', 'placed>ready',
    'roasted>ready', 'placed>fulfilled', 'scheduled>fulfilled', 'roasted>fulfilled', 'ready>fulfilled',
    'expired>fulfilled', 'fulfilled>ready',
    -- "On the shelf" was a wrong tap, within two minutes.
    'ready>roasted', 'ready>placed',
    -- The bag is torn or gone, and there is no other one.
    'roasted>placed', 'expired>placed'];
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
