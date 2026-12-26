-- 0038_connections.sql
-- The shop system, the register and the bank of a roaster hand in their numbers by themselves (Web 18.6, 17.9, version 1.2).

-- ---------------------------------------------------------------------------
-- 1. What is connected
-- ---------------------------------------------------------------------------
-- Everything here is about the owner's own business, so our own code cannot read it (migration 0008). Only the job that writes
-- the review sees which ones there are. It reads and writes the numbers as the person who pressed "Connect".

create table connection (
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  source         text not null check (source in ('shopify', 'square', 'bank')),
  -- "blue-door.myshopify.com", a seller at Square, an account at the bank as our payment company calls it
  external_id    text not null check (char_length(external_id) between 1 and 200),
  name           text not null check (char_length(name) between 1 and 200),
  -- For which of their places it speaks. A bank is no place where anything is sold.
  places         text[] not null default '{}' check (places <@ array['counter', 'website']),
  takes_people   boolean not null default false,
  -- From this day on. What was before stays as it was typed or uploaded.
  starts_on      date not null,
  -- Everything until then is here. Null: the first reading is not through yet.
  pulled_until   timestamptz,
  -- A long reading goes on from here. Null: none is going on.
  reading_from   timestamptz,
  pulled_at      timestamptz,
  -- What a bank says is in the account
  balance_cents  integer,
  trouble        text check (trouble in ('silent', 'signed_out', 'left')),
  trouble_since  timestamptz,
  connected_by   text not null,
  connected_at   timestamptz not null,
  ended_at       timestamptz,
  constraint a_place_or_a_bank check ((source = 'bank') = (cardinality(places) = 0)),
  constraint trouble_has_a_day check ((trouble is null) = (trouble_since is null))
);
create unique index connection_once_idx on connection (roastery_id, source, external_id) where ended_at is null;
create index connection_runs_idx on connection (pulled_at) where ended_at is null;
alter table connection enable row level security;
grant select, insert, update on connection to hb_app;
create policy numbers_read on connection for select to hb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on connection for insert to hb_app
  with check (connected_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_change on connection for update to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
-- The job looks for the ones that are due, and writes down why one does not work.
grant select on connection to hb_numbers;
grant update (trouble, trouble_since, pulled_at, ended_at) on connection to hb_numbers;
create policy job_read on connection for select to hb_numbers using (true);
create policy job_notes on connection for update to hb_numbers using (true) with check (true);

-- The keys to the other side, closed with a key of ours that is not in the database. They say nothing about money, so our own
-- code holds them, and no person ever reads them.
create table connection_key (
  connection_id  uuid primary key references connection (id) on delete cascade,
  sealed         text not null,
  saved_at       timestamptz not null
);
alter table connection_key enable row level security;
grant select, insert, update, delete on connection_key to hb_system;
create policy system_all on connection_key for all to hb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- 2. What it brings
-- ---------------------------------------------------------------------------
-- A connection keeps one done "file" for each place, which speaks for every day until the last answer. So every sum that knows
-- files knows it, too. Orders with a name that nobody has explained yet wait in a second one, like in a file (Web 18.7).
alter table business_file add column connection_id uuid references connection (id) on delete set null;
create unique index business_file_of_a_connection_idx on business_file (connection_id, place) where done_at is not null;
create unique index business_file_waits_idx on business_file (connection_id, place) where done_at is null;

-- The lines of a file can hold names of customers. The nightly job needs to know that a file is there, and not what is in it.
revoke select on business_file from hb_numbers;
grant select (id, roastery_id, kind, place, source, name, covers_from, covers_until, brought, sent_at, done_at, connection_id)
  on business_file to hb_numbers;

-- Whoever sends a file is written down. Any other manager may answer what is in it, and finish it.
drop policy manager_write on business_file;
create policy manager_sends on business_file for insert to hb_app
  with check (sent_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_change on business_file for update to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_drop on business_file for delete to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

alter table import_memory drop constraint import_memory_kind_check;
alter table import_memory add constraint import_memory_kind_check
  check (kind in ('catalog', 'sales', 'roast_log', 'bank'));

-- The job can say one thing more: a source does not let us in any more.
drop policy job_insert on outbox;
create policy job_insert on outbox for insert to hb_numbers
  with check (kind in ('week_ready', 'month_ready', 'number_missing', 'order_green', 'tax_date', 'batch_loss', 'cash_low',
                       'source_stopped')
              and only_ids_and_dates(payload));

-- Money that left the bank, until it stands among the costs.
create table bank_line (
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  connection_id  uuid not null references connection (id) on delete cascade,
  external_id    text not null,
  left_on        date not null,
  amount_cents   integer not null check (amount_cents > 0),
  description    text not null check (char_length(description) <= 500),
  -- waits: nobody has said what it was for. known: it was among the costs already. a_cost: it became one.
  status         text not null default 'waits' check (status in ('waits', 'known', 'a_cost', 'not_a_cost')),
  expense_id     uuid references expense (id) on delete set null,
  created_at     timestamptz not null,
  unique (connection_id, external_id)
);
create index bank_line_waits_idx on bank_line (roastery_id, left_on desc) where status = 'waits';
create unique index bank_line_expense_idx on bank_line (expense_id) where expense_id is not null;
alter table bank_line enable row level security;
grant select, insert, update, delete on bank_line to hb_app;
create policy numbers_read on bank_line for select to hb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on bank_line for all to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- The page to which the other companies send people back is /connected. So no shop can have that short address.
alter table roastery drop constraint roastery_link_name_is_free;
alter table roastery add constraint roastery_link_name_is_free check (link_name not in (
      'about', 'account', 'admin', 'api', 'app', 'bag', 'blog', 'business', 'calendar', 'careers', 'cart',
      'checkout', 'cities', 'city', 'claim', 'claims', 'coffee', 'coffees', 'connected', 'contact', 'events',
      'faq', 'files', 'gift', 'gifts', 'guide', 'guides', 'hello', 'help', 'hereabouts', 'hi', 'home', 'image',
      'images', 'jobs', 'join', 'learn', 'legal', 'login', 'mail', 'map', 'market', 'markets', 'new', 'news',
      'offers', 'office', 'order', 'orders', 'out', 'partners', 'pay', 'picture', 'pictures', 'points',
      'prepared', 'press', 'privacy', 'quiz', 'receipt', 'refunds', 'rewards', 'roast', 'roaster', 'roasters',
      'roasts', 'robots', 'search', 'security', 'settings', 'shipping', 'shop', 'signin', 'signup', 'sitemap',
      'start', 'static', 'status', 'stop', 'stopped', 'stories', 'subscribe', 'support', 'taste', 'team',
      'terms', 'test', 'today', 'track', 'welcome', 'wholesale', 'www'));
