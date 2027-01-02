-- The whole database: every table with its constraints, indexes, rights and policies, and the rows that a new one begins with.
-- No server has run it yet. Until the first one has, a change is made here. From then on it is a new file (`docs/DEPLOY.md`).
--
-- Who is asking (`docs/ARCHITECTURE.md`, "Security"; `packages/adapters/src/postgres/actor.ts`):
--   * eb_app: a visitor, a customer or somebody on the team of a roastery. eb_system: our own trusted code (checkout, webhooks, worker, our
--     pages). eb_numbers: the nightly job that counts for the owners. eb_auth: signing in.
--   * The API logs in as a role that owns nothing and inherits nothing. Every transaction begins by choosing one of these and saying who the
--     actor is, in settings of this transaction (app.user_id, app.checkout_id). A question outside of that gets "permission denied".
--   * Row-level security: the database itself refuses rows that the actor may not touch, also if the code forgets a `where`.
-- Every table switches it on and has its policies. A test fails for one that does not.

create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists btree_gist;

-- The roles belong to the whole server, and somebody else may have made them in the same moment.
do $$
declare
  one text;
begin
  foreach one in array array['eb_app', 'eb_system', 'eb_numbers', 'eb_auth'] loop
    begin
      execute format('create role %I nologin', one);
    exception when duplicate_object or unique_violation then null;
    end;
    execute format('grant usage on schema public to %I', one);
  end loop;
  -- `pnpm first-of-us` and `pnpm ten-sums` run with the login that owns the tables, and work as our own code does: they switch to
  -- eb_system. A superuser may switch to every role. At a host such as Neon the owner is none, and PostgreSQL 16 gives whoever makes a
  -- role only the right to hand it on, not to use it.
  foreach one in array array['eb_app', 'eb_system', 'eb_numbers'] loop
    if not pg_has_role(current_user, one, 'SET') then
      execute format('grant %I to current_user with inherit false, set true', one);
    end if;
  end loop;
end $$;

-- The functions stand beside the tables that they are about, and some of them name one that comes further down.
set local check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Who is asking
-- ---------------------------------------------------------------------------

-- The signed-in user, or null for a visitor.
create function app_user_id() returns text
  language sql stable
  as $$ select nullif(current_setting('app.user_id', true), '') $$;
revoke all on function app_user_id() from public;
grant execute on function app_user_id() to eb_app, eb_system, eb_numbers;

-- Set when a guest opens the link in their receipt: they may see that one checkout.
create function app_checkout_id() returns uuid
  language sql stable
  as $$ select nullif(current_setting('app.checkout_id', true), '')::uuid $$;
revoke all on function app_checkout_id() from public;
grant execute on function app_checkout_id() to eb_app, eb_system, eb_numbers;

-- The shops of the one who asks, by what they may do there. An accountant is on the team and must not see customers, so each level names
-- its roles.
create function app_roastery_ids(min_role text) returns uuid[]
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select coalesce(array_agg(x.roastery_id), '{}')
    from (
      select m.roastery_id
      from roastery_member m
      where m.user_id = nullif(current_setting('app.user_id', true), '')
        and case min_role
              when 'member'  then true
              -- A tablet of the shop can do what staff can.
              when 'staff'   then m.role in ('owner', 'manager', 'staff', 'device')
              when 'manager' then m.role in ('owner', 'manager')
              when 'owner'   then m.role = 'owner'
              when 'numbers' then m.role in ('owner', 'manager', 'accountant')
              when 'review'  then m.role in ('owner', 'manager', 'accountant') or m.sees_review
              else false
            end
      union
      -- Our own people, for as long as the owner lets them, and only to look.
      select s.roastery_id
      from support_access s
      where min_role in ('numbers', 'review')
        and s.roastery_id = nullif(current_setting('app.support_roastery_id', true), '')::uuid
        and s.revoked_at is null
        and now() < s.until_at
      union
      -- Our own people again: a shop that we type in, until its owner presses the button in our email. Never its numbers,
      -- and nothing that only an owner does.
      select p.roastery_id
      from prepared_shop p
      where min_role in ('member', 'staff', 'manager')
        and p.opened_at is null
        and exists (select 1 from auth_user u join our_staff o on o.email = u.email::citext and o.removed_at is null
                    where u.id = nullif(current_setting('app.user_id', true), ''))
    ) x
  $$;
revoke all on function app_roastery_ids(text) from public;
grant execute on function app_roastery_ids(text) to eb_app, eb_system, eb_numbers;

create function app_company_ids() returns uuid[]
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select coalesce(array_agg(m.company_id), '{}')
    from company_member m
    where m.user_id = nullif(current_setting('app.user_id', true), '')
  $$;
revoke all on function app_company_ids() from public;
grant execute on function app_company_ids() to eb_app, eb_system;

-- `role` is what the server asked for at the start of the transaction. Inside such a function it is still that one.
create function app_may_count(shop uuid) returns boolean
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select shop = any (app_roastery_ids('numbers')) or current_setting('role', true) = 'eb_numbers'
  $$;
revoke all on function app_may_count(uuid) from public;

-- Everybody sees whether a shop takes orders. Only its team reads why we stopped them.
create function app_held_because(shop uuid) returns text
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select r.held_because from roastery r where r.id = shop and shop = any (app_roastery_ids('member'))
  $$;
revoke all on function app_held_because(uuid) from public;
grant execute on function app_held_because(uuid) to eb_app;

-- The review and the message about it are written in one step. The message says which roastery and which day, never an amount: our own code
-- reads the outbox and must not learn one from it.
create function only_ids_and_dates(payload jsonb) returns boolean
  language sql immutable
  as $$
    select payload ? 'roastery_id' and not exists (
      select 1 from jsonb_each(payload) e
      where jsonb_typeof(e.value) <> 'string'
         or e.value #>> '{}' !~ '^([0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9]{4}-[0-9]{2}-[0-9]{2})$')
  $$;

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

-- A row cannot name another shop's coffee, lot or customer. The policies check roastery_id; this checks that the thing it points at
-- belongs to the same roastery.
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

-- A test order walks through the steps and does nothing else: no money, no label, no points, and no report that would end up in a pattern.
-- A clock job deletes it after a day.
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

-- EB-1042. A payment with several orders gives them letters: EB-1042-A, EB-1042-B.
create sequence checkout_number start 1001;
grant usage on sequence checkout_number to eb_system;
create sequence wholesale_order_number start 1001;
grant usage on sequence wholesale_order_number to eb_system;
create sequence wholesale_bill_number start 101;
grant usage on sequence wholesale_bill_number to eb_system;

-- ---------------------------------------------------------------------------
-- Cities
-- ---------------------------------------------------------------------------

-- A metro area we operate in. Chicago is the first row, not a special case.
create table market (
  id                     uuid primary key default gen_random_uuid(),
  slug                   text not null unique,
  name                   text not null,
  -- planned: built but not public. live: open. paused: hidden from customers.
  status                 text not null default 'planned' check (status in ('planned', 'live', 'paused')),
  timezone               text not null,
  country                char(2) not null default 'US',
  currency               char(3) not null default 'usd',
  center_lat             double precision not null,
  center_lng             double precision not null,
  -- State or province codes a roastery in this market may ship to. Data, not code.
  shipping_regions       text[] not null default '{}',
  created_at             timestamptz not null default now(),
  pickup_hold_days       integer not null default 7 check (pickup_hold_days between 1 and 30),
  shop_closed_extra_days integer not null default 2 check (shop_closed_extra_days between 0 and 14),
  report_days            integer not null default 14 check (report_days between 1 and 90),
  auto_approve_cents     integer not null default 2500 check (auto_approve_cents >= 0),
  parcel_late_days       integer not null default 3 check (parcel_late_days between 1 and 14),
  nearby_miles           integer not null default 40 check (nearby_miles between 1 and 200),
  support_answer_hours   integer not null default 4 check (support_answer_hours between 1 and 72),
  ready_sale_days        integer not null default 7 check (ready_sale_days between 1 and 21),
  partner_places         integer not null default 10 check (partner_places >= 0),
  partner_months         integer not null default 6 check (partner_months between 1 and 60),
  notice_from_hour       integer not null default 7 check (notice_from_hour between 0 and 23),
  notice_until_hour      integer not null default 21 check (notice_until_hour between 1 and 24),
  claim_owner_days       integer not null default 3 check (claim_owner_days between 1 and 14),
  claim_protected_days   integer not null default 7 check (claim_protected_days between 0 and 60),
  -- Days after the first order in which a shop can sell without a bank (Web 6.8).
  bank_days              integer not null default 14 check (bank_days between 0 and 60),
  person_from_reports    integer not null default 3 check (person_from_reports >= 2),
  batch_from_reports     integer not null default 2 check (batch_from_reports >= 2),
  shop_answer_hours      integer not null default 24 check (shop_answer_hours between 1 and 72),
  -- Who files the tax on orders from here. In Illinois the shop does, until everything sold through us there reaches a limit
  -- (sales_tax_rule.marketplace_from_cents); from then on we do. The order keeps what was true when it was paid, like its commission.
  tax_filed_by           text not null default 'roastery' check (tax_filed_by in ('roastery', 'eightblocks')),
  -- What a card payment costs. A setting like the others, because the card company can change it.
  card_rate_bps          integer not null default 290 check (card_rate_bps between 0 and 1000),
  card_fixed_cents       integer not null default 30 check (card_fixed_cents between 0 and 500),
  -- "To the middle of the market" needs an address the mail knows. Typed with the city (Web 10.16).
  center_city            text,
  center_postal_code     text,
  center_region          text,
  added_by               text,
  -- "Choose your city" (Web 12.11). A planned city is ours alone until we say that it is coming.
  announced_at           timestamptz,
  -- Businesses that buy 5 lb bags (Web 13.4 to 13.14, docs/WHOLESALE.md). A company has an account at each roaster it buys from. Every
  -- order belongs to one roaster and one roast. Bills collect what went out. Of the coffee, for an account that found the roaster here: in
  -- its first months, and after them. One that the roaster brought costs nothing.
  wholesale_first_bps    integer not null default 1000 check (wholesale_first_bps between 0 and 10000),
  wholesale_later_bps    integer not null default 500 check (wholesale_later_bps between 0 and 10000),
  wholesale_first_months integer not null default 12 check (wholesale_first_months between 0 and 60),
  -- A bank transfer through the payment company, paid by the roaster like the fee of a card.
  bank_rate_bps          integer not null default 80 check (bank_rate_bps between 0 and 10000),
  bank_max_cents         integer not null default 500 check (bank_max_cents >= 0),
  constraint market_notice_hours check (notice_from_hour < notice_until_hour),
  -- Before a city opens, we know its middle: boxes are priced from there, and the state says which taxes count.
  constraint market_has_a_middle check (status = 'planned' or (center_city is not null and center_postal_code is not null and center_region is not null))
);
alter table market enable row level security;
-- In policies, calls are written as (select f()) so Postgres evaluates them once per query instead of once per row, and membership is "=
-- any (array)" so it can use an index. Measured on 600,000 orders: see docs/ARCHITECTURE.md, "Performance".
grant select on market to eb_app;
grant select, insert, update, delete on market to eb_system;
grant select on market to eb_numbers;
create policy system_all on market for all to eb_system using (true) with check (true);
create policy public_read on market for select to eb_app using (true);
create policy job_read on market for select to eb_numbers using (true);

-- A city that opens later cannot take an address that a shop prints on its cards (`link_name_stays` holds the other way round).
create function city_address_is_free() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
begin
  if exists (select 1 from roastery r where r.link_name = new.slug) then
    raise exception 'city_address_is_free: a shop prints % on its cards', new.slug using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger city_address_is_free before insert or update of slug on market
  for each row execute function city_address_is_free();

create table neighborhood (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null,
  name       text not null,
  kind       text not null check (kind in ('city_area', 'suburb')),
  created_at timestamptz not null default now(),
  -- Two markets may both have a "downtown".
  market_id  uuid not null references market (id),
  -- "0.8 mi", the three closest roasts and the 40 miles are worked out from these points (packages/core/src/directory/near.ts), so nobody
  -- has to ask a map service while a page opens.
  center_lat double precision check (center_lat between -90 and 90),
  center_lng double precision check (center_lng between -180 and 180),
  constraint neighborhood_market_slug_key unique (market_id, slug)
);
alter table neighborhood enable row level security;
grant select on neighborhood to eb_app;
grant select, insert, update, delete on neighborhood to eb_system;
create policy system_all on neighborhood for all to eb_system using (true) with check (true);
create policy public_read on neighborhood for select to eb_app using (true);

-- Every ZIP code of the country, not only ours, so somebody in Milwaukee hears how far away we are. Loaded from a public list. The name
-- people see is the neighborhood's, if the ZIP code belongs to one.
create table postal_area (
  country         char(2) not null default 'US',
  postal_code     text not null,
  city            text not null,
  region          text not null,
  lat             double precision not null check (lat between -90 and 90),
  lng             double precision not null check (lng between -180 and 180),
  neighborhood_id uuid references neighborhood (id) on delete set null,
  primary key (country, postal_code)
);
create index postal_area_city_idx on postal_area (country, lower(city), region);
create index postal_area_neighborhood_idx on postal_area (neighborhood_id) where neighborhood_id is not null;
alter table postal_area enable row level security;
grant select on postal_area to eb_app;
grant select, insert, update, delete on postal_area to eb_system;
create policy public_read on postal_area for select to eb_app using (true);
create policy system_all on postal_area for all to eb_system using (true) with check (true);

-- A storm, or our own servers were down: what was promised for such a day counts for nobody.
create table excused_day (
  market_id uuid not null references market (id) on delete cascade,
  day       date not null,
  why       text not null check (why in ('storm', 'outage')),
  added_by  text not null,
  added_at  timestamptz not null,
  primary key (market_id, day)
);
alter table excused_day enable row level security;
grant select, insert, update, delete on excused_day to eb_system;
create policy system_all on excused_day for all to eb_system using (true) with check (true);

create table sales_tax_rule (
  -- ours, one row for a state and a time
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
  form_name              text not null default '',
  site_name              text not null default '',
  site_url               text not null default '',
  resale_form            text not null default '',
  -- Which line of the form a number goes on: {"tookIn":"1", ...}
  form_lines             jsonb not null default '{}',
  unique (region, valid_from)
);
alter table sales_tax_rule enable row level security;
grant select on sales_tax_rule to eb_app;
grant select, insert, update, delete on sales_tax_rule to eb_system;
grant select on sales_tax_rule to eb_numbers;
create policy system_all on sales_tax_rule for all to eb_system using (true) with check (true);
create policy public_read on sales_tax_rule for select to eb_app, eb_numbers using (true);

-- Ours: the whole rate of a town, from a day on. Neighbors differ: a town may add 1% of its own on groceries, and most suburbs do. One of
-- us looks it up before the first shop of a town opens, and again on every June 1 and December 1 (taxRateOn, townsToLookUp). No row means
-- that no shop opens there.
create table sales_tax_rate (
  id         uuid primary key default gen_random_uuid(),
  region     text not null,
  town       text not null,
  -- groceries: coffee beans. general: drinks, food to eat now, mugs, filters.
  kind       text not null check (kind in ('groceries', 'general')),
  rate_bps   integer not null check (rate_bps between 0 and 2000),
  valid_from date not null,
  source_url text not null,
  checked_on date not null,
  -- What a town asks on top and on a form of its own. Shown beside the sheet, counted nowhere.
  note       text check (char_length(note) <= 300),
  unique (region, town, kind, valid_from)
);
alter table sales_tax_rate enable row level security;
grant select on sales_tax_rate to eb_app;
grant select, insert, update, delete on sales_tax_rate to eb_system;
grant select on sales_tax_rate to eb_numbers;
create policy system_all on sales_tax_rate for all to eb_system using (true) with check (true);
create policy public_read on sales_tax_rate for select to eb_app, eb_numbers using (true);

-- Above which sum, and from how many payments on, a payment company has to send a shop the yearly form (1099-K). Looked up by hand, like
-- the tax rates.
create table tax_form_rule (
  -- a state, or 'US' for everybody
  region      text not null,
  -- payments of this year and later
  from_year   integer not null,
  above_cents integer not null,
  -- at least so many
  payments    integer not null,
  source      text not null,
  checked_on  date not null,
  primary key (region, from_year)
);
alter table tax_form_rule enable row level security;
grant select, insert, update on tax_form_rule to eb_system;
create policy system_all on tax_form_rule for all to eb_system using (true) with check (true);

-- "Which license is right?" Each town and county has its own, so they hang off the city.
create table license_hint (
  market_id  uuid not null references market (id) on delete cascade,
  place      text not null check (char_length(place) between 2 and 60),
  paper      text not null check (char_length(paper) between 2 and 200),
  sort_order smallint not null default 0,
  primary key (market_id, place)
);
alter table license_hint enable row level security;
grant select, insert, update, delete on license_hint to eb_system;
create policy system_all on license_hint for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- People and how they sign in
-- ---------------------------------------------------------------------------

create table auth_user (
  id             text primary key,
  name           text not null default '',
  email          text not null unique check (email = lower(email)),
  email_verified boolean not null default false,
  image          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
-- People, and what we tell them
create index auth_user_lower_email_idx on auth_user (lower(email));
alter table auth_user enable row level security;
-- Our own code writes emails and answers customers, so it may read who somebody is, and nothing that opens a door. It may end a person's
-- sessions (sign out everywhere, a stopped account) and delete the person. A person sees themselves, and the people they work with. A
-- tablet has a sign-in and no person behind it. Our server makes it, and never one for somebody.
grant select (id, name, email) on auth_user to eb_app;
grant insert, delete on auth_user to eb_system;
grant select (id, name, email, email_verified, created_at) on auth_user to eb_system;
grant update (name, email, email_verified, updated_at) on auth_user to eb_system;
grant select, insert, update, delete on auth_user to eb_auth;
create policy auth_all on auth_user for all to eb_auth using (true) with check (true);
create policy system_read on auth_user for select to eb_system using (true);
create policy system_update on auth_user for update to eb_system using (true) with check (true);
create policy system_delete on auth_user for delete to eb_system using (true);
create policy system_adds_devices on auth_user for insert to eb_system with check (id like 'device-%' and email like 'device-%@devices.invalid');

-- Who a customer is: one row for each address, with the account once there is one. Whoever pays, follows a shop or was brought by one points
-- here, so nobody works out from an account or an address whether two of them are the same person. A guest whose last trace is gone has no
-- row anymore.
create table customer (
  id         uuid primary key default gen_random_uuid(),
  email      citext not null unique,
  user_id    text unique references auth_user (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table customer enable row level security;
grant select on customer to eb_app;
grant select, insert, update, delete on customer to eb_system;
create policy system_all on customer for all to eb_system using (true) with check (true);
create policy own_read on customer for select to eb_app using (user_id = (select app_user_id()));

-- The row of an address. It is made if there is none yet.
create function customer_of(address citext) returns uuid
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  one uuid;
begin
  select k.id into one from customer k where k.email = address;
  if one is null then
    -- Another window may have made it in the same moment.
    insert into customer (email) values (address) on conflict (email) do update set email = excluded.email returning id into one;
  end if;
  return one;
end $$;
revoke all on function customer_of(citext) from public;
grant execute on function customer_of(citext) to eb_system;

-- Two rows are one person. What hangs on the first goes to the second. What both have stays as the second has it, except who brought them to a
-- shop: the first touch counts, and so the earlier one of two links.
create function join_customers(p_from uuid, p_to uuid) returns void
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  t text;
begin
  if p_from is null or p_to is null or p_from = p_to then return; end if;
  delete from customer_roastery_link l using customer_roastery_link x
    where l.customer_id in (p_from, p_to) and x.customer_id in (p_from, p_to) and x.roastery_id = l.roastery_id
      and (x.first_touch_at, x.customer_id) < (l.first_touch_at, l.customer_id);
  foreach t in array array['roastery_follow', 'customer_roastery_link'] loop
    execute format('delete from %I f where f.customer_id = $1
      and exists (select 1 from %I x where x.customer_id = $2 and x.roastery_id = f.roastery_id)', t, t) using p_from, p_to;
    execute format('update %I set customer_id = $2 where customer_id = $1', t) using p_from, p_to;
  end loop;
  -- orders.customer_id follows its checkout by itself.
  update checkout set customer_id = p_to where customer_id = p_from;
  delete from customer where id = p_from;
end $$;
revoke all on function join_customers(uuid, uuid) from public;

-- Every account is a customer, also before it has bought anything, and has the address of its row. The tablets of a shop are none.
create function account_is_a_customer() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  guest uuid;
  account uuid;
begin
  if new.id like 'device-%' then return null; end if;
  if tg_op = 'UPDATE' then
    -- They may have bought something without an account with their new address. An address stands here only once, so the row of the guest lets go
    -- of it first. What moves over then finds the new address in its row, and no letter goes to the old one.
    select k.id into guest from customer k where k.email = new.email::citext and k.user_id is null;
    select k.id into account from customer k where k.user_id = new.id;
    update customer set email = guest::text where id = guest;
    update customer set email = new.email where id = account;
    perform join_customers(guest, account);
  else
    insert into customer (email, user_id) values (new.email, new.id) on conflict (email) do update set user_id = excluded.user_id;
  end if;
  return null;
end $$;
create trigger account_is_a_customer after insert or update of email on auth_user
  for each row execute function account_is_a_customer();

create table auth_session (
  id              text primary key,
  token           text not null unique,
  user_id         text not null references auth_user (id) on delete cascade,
  expires_at      timestamptz not null,
  -- "Chrome on a Mac" in the list of places where somebody is signed in, and in the mail about a new one.
  user_agent      text,
  ip_address      text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- "After the code, we ask for your passkey" (Web 10.18). A session remembers when it was proven with one. Our doors want it on the same
  -- day, so a mailbox that somebody else reads opens nothing of ours.
  with_passkey_at timestamptz,
  -- A page of the website that was opened from an app (roasters 8.9). It ends together with the sign-in from which it was opened.
  opened_from     text references auth_session (id) on delete cascade
);
create index auth_session_user_idx on auth_session (user_id);
create index auth_session_opened_from_idx on auth_session (opened_from) where opened_from is not null;
alter table auth_session enable row level security;
grant delete on auth_session to eb_system;
grant select (id, user_id, expires_at, user_agent, created_at, opened_from) on auth_session to eb_system;
grant update (opened_from) on auth_session to eb_system;
grant select, insert, update, delete on auth_session to eb_auth;
create policy auth_all on auth_session for all to eb_auth using (true) with check (true);
create policy system_read on auth_session for select to eb_system using (true);
create policy system_delete on auth_session for delete to eb_system using (true);
create policy system_hang on auth_session for update to eb_system using (true) with check (true);

create table auth_account (
  -- Google or Apple, tied to one of our users
  id                       text primary key,
  account_id               text not null,
  provider_id              text not null,
  user_id                  text not null references auth_user (id) on delete cascade,
  access_token             text,
  refresh_token            text,
  id_token                 text,
  access_token_expires_at  timestamptz,
  refresh_token_expires_at timestamptz,
  scope                    text,
  -- we have no passwords
  password                 text check (password is null),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (provider_id, account_id)
);
create index auth_account_user_idx on auth_account (user_id);
alter table auth_account enable row level security;
-- With which of Google and Apple somebody signs in, and since when. Never a key or a token. Somebody who takes their email back ends what
-- was added since, because it was not them.
grant delete on auth_account to eb_system;
grant select (id, provider_id, user_id, created_at) on auth_account to eb_system;
grant select, insert, update, delete on auth_account to eb_auth;
create policy auth_all on auth_account for all to eb_auth using (true) with check (true);
create policy system_read on auth_account for select to eb_system using (true);
create policy system_delete on auth_account for delete to eb_system using (true);

create table auth_verification (
  -- the six numbers from the email, as a hash
  id         text primary key,
  identifier text not null,
  value      text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index auth_verification_identifier_idx on auth_verification (identifier);
alter table auth_verification enable row level security;
-- What the nightly tidying may let go of. Of a code we see when it ran out, and nothing else.
grant delete on auth_verification to eb_system;
grant select (id, expires_at) on auth_verification to eb_system;
grant select, insert, update, delete on auth_verification to eb_auth;
create policy auth_all on auth_verification for all to eb_auth using (true) with check (true);
create policy system_read on auth_verification for select to eb_system using (true);
create policy system_delete on auth_verification for delete to eb_system using (true);

create table auth_passkey (
  id            text primary key,
  name          text,
  public_key    text not null,
  user_id       text not null references auth_user (id) on delete cascade,
  credential_id text not null unique,
  counter       integer not null,
  device_type   text not null,
  backed_up     boolean not null,
  transports    text,
  aaguid        text,
  created_at    timestamptz default now()
);
create index auth_passkey_user_idx on auth_passkey (user_id);
alter table auth_passkey enable row level security;
grant delete on auth_passkey to eb_system;
grant select (id, user_id, created_at) on auth_passkey to eb_system;
grant select, insert, update, delete on auth_passkey to eb_auth;
create policy auth_all on auth_passkey for all to eb_auth using (true) with check (true);
create policy system_read on auth_passkey for select to eb_system using (true);
create policy system_delete on auth_passkey for delete to eb_system using (true);

create table auth_rate_limit (
  id           text primary key,
  key          text not null unique,
  count        integer not null,
  last_request bigint not null
);
alter table auth_rate_limit enable row level security;
grant select, insert, update, delete on auth_rate_limit to eb_auth;
create policy auth_all on auth_rate_limit for all to eb_auth using (true) with check (true);

create table customer_profile (
  user_id             text primary key,
  display_name        text,
  created_at          timestamptz not null default now(),
  -- "Suggestions from my orders" (App 8.22). Off means that Today and Shop sort by the taste answers only.
  suggest_from_orders boolean not null default true,
  -- They have said it once. It counts for the next orders, too.
  name_for_counter    text check (char_length(name_for_counter) between 1 and 100),
  constraint customer_profile_person foreign key (user_id) references auth_user (id)
);
alter table customer_profile enable row level security;
grant select, insert, update on customer_profile to eb_app;
grant select, insert, update, delete on customer_profile to eb_system;
create policy system_all on customer_profile for all to eb_system using (true) with check (true);
create policy own_all on customer_profile for all to eb_app
  using (user_id = (select app_user_id()))
  with check (user_id = (select app_user_id()));

create table saved_address (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null,
  label       text,
  recipient   text not null,
  street      text not null,
  unit        text,
  city        text not null,
  region      text not null,
  postal_code text not null,
  note        text,
  checked     text not null default 'unknown' check (checked in ('ok', 'unit_missing', 'overruled', 'unknown')),
  is_default  boolean not null default false,
  created_at  timestamptz not null default now(),
  constraint saved_address_person foreign key (user_id) references auth_user (id)
);
create index saved_address_user_idx on saved_address (user_id);
create unique index saved_address_default_idx on saved_address (user_id) where is_default;
alter table saved_address enable row level security;
-- The customer's own things.
grant select, insert, update, delete on saved_address to eb_app;
grant select, insert, update, delete on saved_address to eb_system;
create policy system_all on saved_address for all to eb_system using (true) with check (true);
create policy own_all on saved_address for all to eb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));

-- One switch per kind of message. Order messages are not here: they are always sent.
create table message_preference (
  user_id    text not null,
  channel    text not null check (channel in ('email', 'push')),
  topic      text not null check (topic in ('orders', 'lock_screen', 'roast_days', 'new_coffee', 'openings', 'one_question', 'runs_out',
    'at_its_best', 'offers')),
  enabled    boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, channel, topic),
  constraint message_preference_person foreign key (user_id) references auth_user (id)
);
alter table message_preference enable row level security;
grant select, insert, update, delete on message_preference to eb_app;
grant select, insert, update, delete on message_preference to eb_system;
create policy system_all on message_preference for all to eb_system using (true) with check (true);
create policy own_all on message_preference for all to eb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));

-- "Stop these emails" (Web 4.12): one tap in the email, without signing in, also for somebody who has no account. Every email that sells
-- something needs it, and the job that sends asks here first. We keep a fingerprint of the address, not the address, so the stop holds
-- after an account is deleted.
create table email_off (
  email_hash  text not null,
  topic       text not null check (topic in (
    'roast_days', 'new_coffee', 'openings', 'one_question', 'tell_me_when', 'offers', 'listing_report', 'from_roaster', 'points',
    'everything')),
  -- null: from everybody
  roastery_id uuid,
  off_at      timestamptz not null default now(),
  check (topic <> 'from_roaster' or roastery_id is not null)
);
create unique index email_off_once_idx on email_off (email_hash, topic, roastery_id) nulls not distinct;
create index email_off_roastery_idx on email_off (roastery_id) where roastery_id is not null;
alter table email_off enable row level security;
grant select, insert, update, delete on email_off to eb_system;
create policy system_all on email_off for all to eb_system using (true) with check (true);

-- "Your email changed. Was that not you? Change it back." (Web 5.44). After that the old address goes.
create table email_change (
  id         uuid primary key default gen_random_uuid(),
  user_id    text not null,
  old_email  citext not null,
  new_email  citext not null,
  token_hash text not null unique,
  changed_at timestamptz not null default now(),
  undo_until timestamptz not null,
  undone_at  timestamptz,
  constraint email_change_person foreign key (user_id) references auth_user (id),
  check (undo_until > changed_at)
);
create index email_change_user_idx on email_change (user_id);
alter table email_change enable row level security;
grant select, insert, update, delete on email_change to eb_system;
create policy system_all on email_change for all to eb_system using (true) with check (true);

-- "Delete my account" (Web 4.7, App 8.33 to 8.36). It waits until the last order has arrived. Then the name is gone from here too, and only
-- the day and the reason stay.
create table account_deletion (
  id       uuid primary key default gen_random_uuid(),
  user_id  text unique,
  because  text check (because in (
    'buys_elsewhere', 'too_many_messages', 'too_expensive', 'no_roaster_near', 'second_account')),
  asked_at timestamptz not null default now(),
  done_at  timestamptz,
  -- The orders of somebody who left go on as orders of a guest, with this address, until the last one is over. Then the address goes from
  -- here too (docs/JOBS_AND_MESSAGES.md, part 5).
  email    citext,
  check ((done_at is null) = (user_id is not null)),
  constraint account_deletion_forgets check (done_at is null or email is null)
);
create index account_deletion_open_idx on account_deletion (asked_at) where done_at is null;
alter table account_deletion enable row level security;
-- Asking to be deleted, and changing one's mind while an order is still on the way.
grant select, delete on account_deletion to eb_app;
grant insert (user_id, because) on account_deletion to eb_app;
grant select, insert, update, delete on account_deletion to eb_system;
create policy system_all on account_deletion for all to eb_system using (true) with check (true);
create policy own_all on account_deletion for all to eb_app
  using (user_id = (select app_user_id()) and done_at is null)
  with check (user_id = (select app_user_id()) and done_at is null);

-- "Stop this account" (Web 10.20). The pay button says no and shows how to write to us. What is already paid goes on. The email is kept
-- too, so a guest or a new account is the same person.
create table account_stop (
  id         uuid primary key default gen_random_uuid(),
  user_id    text,
  email      citext,
  because    text not null check (char_length(because) between 1 and 500),
  stopped_by text not null,
  stopped_at timestamptz not null default now(),
  lifted_at  timestamptz,
  -- Somebody whom we stopped deletes their account. They stay stopped, or they would order again in the next minute, and their address
  -- becomes a fingerprint, as with whoever said "Stop" (`email_off`).
  email_hash text,
  constraint account_stop_is_somebody check (user_id is not null or email is not null or email_hash is not null)
);
create index account_stop_user_idx on account_stop (user_id) where lifted_at is null;
create index account_stop_email_idx on account_stop (email) where lifted_at is null;
create index account_stop_hash_idx on account_stop (email_hash) where lifted_at is null and email_hash is not null;
alter table account_stop enable row level security;
grant select, insert, update, delete on account_stop to eb_system;
create policy system_all on account_stop for all to eb_system using (true) with check (true);

-- The customer at Stripe that holds somebody's cards. Only our server knows the number.
create table stripe_customer (
  user_id            text primary key,
  stripe_customer_id text not null unique,
  created_at         timestamptz not null default now(),
  constraint stripe_customer_person foreign key (user_id) references auth_user (id)
);
alter table stripe_customer enable row level security;
grant select, insert, update, delete on stripe_customer to eb_system;
create policy system_all on stripe_customer for all to eb_system using (true) with check (true);

-- Who may open our own pages (Web 10.17, 10.18). Nobody else can sign in there, and nobody can without the second step.
create table our_staff (
  email         citext primary key,
  name          text not null,
  can           text not null check (can in ('everything', 'answer_customers')),
  passkey_since timestamptz,
  -- The account that made this key. An address can move to another account, so only the key of this one opens our pages. It is no link: when
  -- the account is gone, they stay closed until one of us says that the key is lost.
  passkey_of    text,
  added_by      text not null,
  added_at      timestamptz not null default now(),
  removed_at    timestamptz
);
alter table our_staff enable row level security;
grant select, insert, update, delete on our_staff to eb_system;
create policy system_all on our_staff for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- What a shop pays
-- ---------------------------------------------------------------------------

create table fee_plan (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  name       text not null,
  created_at timestamptz not null default now(),
  -- The rates of a plan that a shop has never change. A new rate is a new row with a first day, and it carries on the name of the one
  -- before: "standard" stays "standard". Whoever has a plan pays the version that counts on the day of the order.
  family     text not null,
  starts_at  timestamptz,
  told_at    timestamptz,
  added_by   text
);
create unique index fee_plan_first_idx on fee_plan (family) where starts_at is null;
create unique index fee_plan_version_idx on fee_plan (family, starts_at);
alter table fee_plan enable row level security;
grant select, insert, update, delete on fee_plan to eb_system;
create policy system_all on fee_plan for all to eb_system using (true) with check (true);

-- A new version of a plan that costs more needs its letter 30 days before, like another plan does (`fees_rise_with_notice`). Checked at
-- the end of the transaction, when its rates are there.
create function plan_rises_with_notice() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  before uuid;
begin
  if new.starts_at is null then return null; end if;
  select v.id into before from fee_plan v
    where v.family = new.family and v.id <> new.id and coalesce(v.starts_at, '-infinity') < new.starts_at
    order by v.starts_at desc nulls last limit 1;
  if fee_is_dearer(new.id, before)
     and (new.told_at is null or new.starts_at < new.told_at + interval '30 days') then
    raise exception 'A higher fee starts 30 days after the shops were told' using errcode = 'check_violation';
  end if;
  return null;
end $$;

create constraint trigger plan_rises_with_notice after insert or update on fee_plan
  deferrable initially deferred for each row execute function plan_rises_with_notice();

create table fee_rule (
  id          uuid primary key default gen_random_uuid(),
  fee_plan_id uuid not null references fee_plan (id) on delete cascade,
  acquisition text not null check (acquisition in ('platform', 'roastery')),
  order_seq   text not null check (order_seq in ('first', 'repeat', 'any')),
  rate_bps    integer not null check (rate_bps between 0 and 10000),
  unique (fee_plan_id, acquisition, order_seq)
);
alter table fee_rule enable row level security;
grant select, insert, update, delete on fee_rule to eb_system;
create policy system_all on fee_rule for all to eb_system using (true) with check (true);

-- The rates of a plan stay as they are once a shop has it. New rates are a new plan with a first day.
create function fee_rule_stays() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  p fee_plan;
begin
  select * into p from fee_plan where id = old.fee_plan_id;
  -- One that we have announced, and take back before its first day.
  if tg_op = 'DELETE' and p.starts_at > now() then return old; end if;
  if exists (select 1 from roastery_fee_assignment a join fee_plan x on x.id = a.fee_plan_id where x.family = p.family)
     or exists (select 1 from roastery_agreement g join fee_plan x on x.id = g.fee_plan_id where x.family = p.family)
     or (p.family = 'standard' and exists (select 1 from roastery_agreement))
  then
    raise exception 'A shop has these rates. Make a new version with a first day' using errcode = 'check_violation';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger fee_rule_stays before update or delete on fee_rule
  for each row execute function fee_rule_stays();

-- "We write to everybody with an account 30 days before, and say what is different" (Web 11.9). The texts themselves are in the code. Here
-- stands from which day the next ones count, and what we said about them.
create table terms_change (
  starts_on date primary key,
  -- One that was taken back is gone, and the right one can begin on the same day. Its letters are about this one, so they count as new.
  id        uuid not null unique default gen_random_uuid(),
  changes   text[] not null check (cardinality(changes) between 1 and 12),
  told_at   timestamptz not null,
  added_by  text not null,
  check (starts_on >= (told_at at time zone 'UTC')::date + 29)
);
alter table terms_change enable row level security;
grant select (id, starts_on, changes) on terms_change to eb_app;
grant select, insert, delete on terms_change to eb_system;
create policy system_all on terms_change for all to eb_system using (true) with check (true);
create policy public_read on terms_change for select to eb_app using (true);

-- ---------------------------------------------------------------------------
-- Roasteries
-- ---------------------------------------------------------------------------

-- A roastery that has joined and can take orders.
create table roastery (
  id                            uuid primary key default gen_random_uuid(),
  slug                          text not null unique,
  name                          text not null,
  status                        text not null default 'onboarding' check (status in ('page_only', 'onboarding', 'active', 'paused', 'offboarded')),
  stripe_account_id             text unique,
  payouts_enabled               boolean not null default false,
  pickup_enabled                boolean not null default true,
  ships                         boolean not null default false,
  free_shipping_threshold_cents integer check (free_shipping_threshold_cents >= 0),
  timezone                      text not null,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),
  -- Roasteries belong to a market. No silent Chicago time zone: it is copied from the market when the roastery is created, and can differ
  -- if a market spans zones.
  market_id                     uuid not null references market (id),
  -- name: the customer says their name and staff tap "Hand over". code: staff must also enter the customer's code. A roastery can choose
  -- this.
  pickup_proof                  text not null default 'name' check (pickup_proof in ('name', 'code')),
  story                         text check (char_length(story) <= 400),
  pickup_note                   text,
  legal_name                    text,
  legal_address                 text,
  -- Paused: the page stays, no new orders. On paused_until, at 8:00 am, a job turns orders on again. Null while paused: until the owner
  -- turns them on, and we remind them three days after paused_at.
  pause_reason                  text,
  paused_at                     timestamptz,
  paused_until                  date,
  accepts_orders                boolean not null default false,
  claimed_at                    timestamptz,
  claimed_by                    text,
  -- The shop's account at the state's tax office (Web 6.6). While the shop files the sales tax on orders from here, it cannot open without
  -- one. Not granted to eb_app: only our side reads it.
  tax_account                   text,
  -- accepts_orders is the owner's switch. This one is ours, and the owner cannot turn it back.
  held_because                  text check (held_because in (
    'license_ran_out', 'agreement_missing', 'details_unconfirmed', 'bank_missing', 'us')),
  takes_orders                  boolean generated always as ((status = 'active') and accepts_orders and (held_because is null)) stored not null,
  -- eightblocks.market/bluedoor: the short address on counter cards, bags and Instagram (Web 8.9). Whoever comes through it is the shop's
  -- own customer. linkNameFor() makes it once, when the page gets an owner. After that it stays, also when the shop changes its name: it is
  -- printed. The words that are ours: OUR_PATHS in packages/core/src/directory/link-name.ts. A test compares the two lists.
  link_name                     text unique,
  -- A pause without a last day: we remind the owners once.
  pause_reminded_at             timestamptz,
  -- "In the account ending 2207" (Web 9.1). Stripe tells us these four digits and no more.
  bank_last4                    text check (bank_last4 ~ '^[0-9]{4}$'),
  -- "We stopped them. Our email says why." The owner reads it on Today, too.
  held_note                     text check (char_length(held_note) between 3 and 1000),
  held_by                       text,
  held_at                       timestamptz,
  -- The day on which it was gone. Whoever comes back signs again, and begins with the fees that are on offer then.
  left_at                       timestamptz,
  -- Somebody else has it since then: a hand-over, or a license after it had left. What was signed, earned and sold before is not theirs.
  -- Null: whoever began it has it still.
  owner_since                   timestamptz,
  -- A shop can switch it off, for example because people take their bags from an open shelf.
  rings_here                    boolean not null default true,
  -- They roast after closing, so we ask "Did you roast today?" at nine and not at six.
  roasts_late                   boolean not null default false,
  -- When the mail usually comes, in minutes after midnight. The app asks once.
  mail_comes_at                 smallint check (mail_comes_at between 0 and 1439),
  -- What the printer for labels printed last, from whichever device: stickers for bags and labels for boxes have another size.
  printed_last                  text check (printed_last in ('stickers', 'labels')),
  printed_last_at               timestamptz,
  -- The law wants the name and the address of whoever has packed food. Most bags have a label of their own with it (rule 83). null: we have
  -- not asked yet.
  sticker_with_address          boolean,
  -- "The shelf is right", before the shop closes. The line on Today is gone then, on every device.
  shelf_counted_at              timestamptz,
  shelf_counted_by              text,
  -- The day whose orders stand in it. null: a real shop.
  sample_day                    date,
  -- A break can end on another day than somebody had said, and without ending it first: people who wait would read that the shop is back.
  -- It keeps the moment in which it began, and "Still paused?" counts from the last change.
  pause_changed_at              timestamptz,
  constraint roastery_page_only_sells_nothing check (status <> 'page_only' or not accepts_orders),
  constraint roastery_link_name_is_short check (link_name ~ '^[a-z0-9]{3,30}$'),
  constraint roastery_held_by_us_says_why check (held_because is distinct from 'us' or (held_note is not null and held_by is not null and held_at is not null)),
  -- "/pickup" is the page of a friend who picks up, and "/tablet" lets a tablet in. So neither is the short address of a shop.
  constraint roastery_link_name_is_free check (link_name not in (
    'about', 'account', 'admin', 'api', 'app', 'bag', 'blog', 'business', 'calendar', 'careers', 'cart',
    'checkout', 'cities', 'city', 'claim', 'claims', 'coffee', 'coffees', 'connected', 'contact',
    'eightblocks', 'events', 'faq', 'files', 'gallery', 'gift', 'gifts', 'guide', 'guides', 'hello', 'help',
    'hi', 'home', 'image', 'images', 'jobs', 'join', 'learn', 'legal', 'login', 'mail', 'map', 'market',
    'markets', 'new', 'news', 'offers', 'office', 'order', 'orders', 'out', 'partners', 'pay', 'pickup',
    'picture', 'pictures', 'points', 'prepared', 'press', 'privacy', 'quiz', 'receipt', 'refunds', 'rewards',
    'roast', 'roaster', 'roasters', 'roasts', 'robots', 'search', 'security', 'settings', 'shipping', 'shop',
    'signin', 'signup', 'sitemap', 'start', 'static', 'status', 'stop', 'stopped', 'stories', 'subscribe',
    'support', 'tablet', 'taste', 'team', 'terms', 'test', 'today', 'track', 'welcome', 'wholesale', 'www'))
);
create index roastery_market_status_idx on roastery (market_id, status);
create unique index roastery_sample_idx on roastery ((sample_day is not null)) where sample_day is not null;
alter table roastery enable row level security;
-- Roastery: public once active. stripe_account_id is never readable by eb_app. Public page facts. The team's calls go through our server,
-- which checks the owner first. The shop needs longer, and has said until when (App C.9). It takes the place of the hour of the roast.
grant select (id, slug, name, status, payouts_enabled, pickup_enabled, ships, free_shipping_threshold_cents, timezone, created_at,
  updated_at, market_id, pickup_proof, story, pickup_note, legal_name, legal_address, pause_reason, paused_at, paused_until,
  accepts_orders, claimed_at, takes_orders, link_name, rings_here, roasts_late, mail_comes_at, printed_last, printed_last_at,
  sticker_with_address, shelf_counted_at, shelf_counted_by, sample_day) on roastery to eb_app;
grant update (name, pickup_enabled, ships, free_shipping_threshold_cents, updated_at, pickup_proof, story, pickup_note,
  pause_reason, paused_at, paused_until, accepts_orders, rings_here, mail_comes_at, sticker_with_address) on roastery to eb_app;
grant select, insert, update, delete on roastery to eb_system;
grant select (id, slug, name, status, payouts_enabled, timezone, created_at, market_id, accepts_orders, bank_last4) on roastery to
  eb_numbers;
create policy system_all on roastery for all to eb_system using (true) with check (true);
create policy manager_update on roastery for update to eb_app
  using (id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (id = any ((select app_roastery_ids('manager'))::uuid[]));
-- A claimed page is public before it sells anything.
create policy public_read on roastery for select to eb_app
  using (status in ('page_only', 'active', 'paused') or id = any ((select app_roastery_ids('member'))::uuid[]));
create policy job_read on roastery for select to eb_numbers using (true);

create function link_name_stays() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
begin
  if tg_op = 'UPDATE' and old.link_name is not null and new.link_name is distinct from old.link_name
     and not (new.link_name is null and new.status = 'offboarded') then
    raise exception 'link_name_stays: % is printed on cards and bags', old.link_name using errcode = 'check_violation';
  end if;
  if exists (select 1 from market m where m.slug = new.link_name) then
    raise exception 'link_name_stays: % is a city of ours', new.link_name using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger link_name_stays before insert or update of link_name on roastery
  for each row execute function link_name_stays();
-- A new version of a plan under the same name has had its letter to every shop. Under another name it is another plan, and the shop signs
-- for it.
create function opens_on_signed_plan() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  signed_plan uuid;
  plan_now    uuid;
begin
  select g.fee_plan_id into signed_plan from roastery_agreement g
    where g.roastery_id = new.id order by g.signed_at desc limit 1;
  select coalesce(
    (select a.fee_plan_id from roastery_fee_assignment a
      where a.roastery_id = new.id order by a.starts_at desc limit 1),
    (select p.id from fee_plan p where p.family = 'standard' and p.starts_at is null)) into plan_now;
  if (select a.family <> b.family from fee_plan a, fee_plan b where a.id = plan_now and b.id = signed_plan)
     and fee_is_dearer(plan_now, signed_plan) then
    raise exception 'This shop signed a cheaper fee plan' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger opens_on_signed_plan before update of status on roastery
  for each row when (old.status in ('page_only', 'onboarding') and new.status = 'active')
  execute function opens_on_signed_plan();
alter table email_off add constraint email_off_roastery_id_fkey foreign key (roastery_id) references roastery (id) on delete cascade;

-- Which plan a roastery is on, and when. No current row means 'standard'.
create table roastery_fee_assignment (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  fee_plan_id uuid not null references fee_plan (id),
  starts_at   timestamptz not null,
  ends_at     timestamptz,
  -- What a shop pays never goes up by surprise (Web 5.27, 10.13; packages/core/src/pricing/fee-change.ts). told_at is our letter. A trial
  -- that ends on a day named when the shop signed needs no second lock.
  told_at     timestamptz,
  -- Who set a plan, for the history beside it. The change log keeps the rest.
  set_by      text,
  check (ends_at is null or ends_at > starts_at)
);
-- Which commission counts: the plan that started last (commissionFor). Two that start in the same second would make that a coin toss.
create unique index roastery_fee_assignment_roastery_idx on roastery_fee_assignment (roastery_id, starts_at desc);
create index roastery_fee_assignment_plan_idx on roastery_fee_assignment (fee_plan_id);
alter table roastery_fee_assignment enable row level security;
grant select, insert, update, delete on roastery_fee_assignment to eb_system;
create policy system_all on roastery_fee_assignment for all to eb_system using (true) with check (true);

create function fees_rise_with_notice() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  -- The day on which something changes: this plan starts, or it ends sooner than we had said.
  ends_sooner constant boolean := tg_op = 'UPDATE' and new.ends_at < coalesce(old.ends_at, 'infinity');
  on_day      constant timestamptz := case when ends_sooner then new.ends_at else new.starts_at end;
  this_plan   constant uuid := fee_plan_on(new.fee_plan_id, on_day);
  other_plan  uuid;
begin
  select fee_plan_on(coalesce(
    (select a.fee_plan_id from roastery_fee_assignment a
      where a.roastery_id = new.roastery_id and a.id <> new.id and a.starts_at <= on_day
        and (a.ends_at is null or a.ends_at > on_day)
        -- A shop that has left and comes back begins anew.
        and a.starts_at > coalesce((select r.left_at from roastery r where r.id = new.roastery_id), '-infinity')
      order by a.starts_at desc limit 1),
    (select p.id from fee_plan p where p.family = 'standard' and p.starts_at is null)), on_day) into other_plan;
  if (new.told_at is null or on_day < new.told_at + interval '30 days')
     and exists (select 1 from roastery_agreement g where g.roastery_id = new.roastery_id)
     and (ends_sooner and fee_is_dearer(other_plan, this_plan)
          or not ends_sooner and fee_is_dearer(this_plan, other_plan))
  then
    raise exception 'A higher fee starts 30 days after the shop was told' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger fees_rise_with_notice before insert or update on roastery_fee_assignment
  for each row execute function fees_rise_with_notice();

create table roastery_member (
  roastery_id       uuid not null references roastery (id) on delete cascade,
  user_id           text not null,
  role              text not null check (role in ('owner', 'manager', 'staff', 'accountant', 'device')),
  created_at        timestamptz not null default now(),
  -- Both are for staff, and both are off until an owner switches them on.
  sees_review       boolean not null default false,
  answers_customers boolean not null default false,
  primary key (roastery_id, user_id),
  constraint roastery_member_person foreign key (user_id) references auth_user (id)
);
-- Membership is checked on every request from a roastery. Lookup is by user.
create index roastery_member_user_idx on roastery_member (user_id);
alter table roastery_member enable row level security;
-- Team list: you see your own memberships and your teammates. Only owners change it.
grant select, insert, update, delete on roastery_member to eb_app;
grant select, insert, update, delete on roastery_member to eb_system;
create policy system_all on roastery_member for all to eb_system using (true) with check (true);
create policy team_read on roastery_member for select to eb_app
  using (user_id = (select app_user_id()) or roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy owner_insert on roastery_member for insert to eb_app
  with check (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
create policy owner_update on roastery_member for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
create policy owner_delete on roastery_member for delete to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- A page that somebody had who should not, and that never sold anything, is taken back: then nobody is on its team, and its short address
-- is free again. For every other shop both rules hold.
create function roastery_keeps_an_owner() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  if exists (select 1 from roastery r where r.id = old.roastery_id and r.status <> 'offboarded')
     and not exists (select 1 from roastery_member m where m.roastery_id = old.roastery_id and m.role = 'owner')
  then
    raise exception 'A roastery always has at least one owner' using errcode = 'check_violation';
  end if;
  return null;
end $$;

-- Checked at the end of the transaction, so an owner can hand over and leave in one step.
create constraint trigger roastery_keeps_an_owner
  after update of role or delete on roastery_member
  deferrable initially deferred
  for each row when (old.role = 'owner')
  execute function roastery_keeps_an_owner();
-- Whoever leaves the team takes everything along that was theirs in this shop.
create function member_leaves() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  delete from roastery_alert where roastery_id = old.roastery_id and user_id = old.user_id;
  delete from calendar_feed where roastery_id = old.roastery_id and user_id = old.user_id;
  delete from device_day d using device x
    where d.roastery_id = old.roastery_id and x.id = d.device_id and x.user_id = old.user_id;
  update shop_device set acts_for = null, acts_until = null where roastery_id = old.roastery_id and acts_for = old.user_id;
  return old;
end $$;
revoke all on function member_leaves() from public;

create trigger member_leaves after delete on roastery_member
  for each row execute function member_leaves();
create policy own_or_team_read on auth_user for select to eb_app
  using (id = (select app_user_id())
  or id in (select m.user_id from roastery_member m
  where m.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));

create table staff_invite (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  email         citext not null,
  role          text not null check (role in ('owner', 'manager', 'staff', 'accountant')),
  token_hash    text not null unique,
  invited_by    text not null,
  expires_at    timestamptz not null,
  accepted_at   timestamptz,
  created_at    timestamptz not null default now(),
  -- "Send again" and "Take it back" (Web 9.4). The invite before stays as a row that opens nothing. So whoever has the old link reads that
  -- it has ended, "Take it back" also reaches the one that was sent a second ago, and the limit of a day counts all of them: "invite, take
  -- back, invite" does not write to strangers in our name without an end.
  taken_back_at timestamptz
);
-- A shop and its team
create index staff_invite_roastery_idx on staff_invite (roastery_id);
alter table staff_invite enable row level security;
grant select (id, roastery_id, email, role, expires_at, accepted_at, created_at, taken_back_at) on staff_invite to eb_app;
grant select, insert, update, delete on staff_invite to eb_system;
create policy system_all on staff_invite for all to eb_system using (true) with check (true);
create policy owner_read on staff_invite for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- Somebody wants into a page that already has an owner. The owner always hears about it first.
create table access_request (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  claim_id    uuid unique,
  person_name text not null,
  email       citext not null,
  says        text not null check (says in ('owner', 'works_there')),
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  answer_by   timestamptz not null,
  answer      text check (answer in ('staff', 'owner', 'unknown_person')),
  answered_by text,
  answered_at timestamptz,
  check ((answer is null) = (answered_at is null))
);
-- These knew only the open ones. There are few rows for each shop, person or order, so one index for all of them does both.
create index access_request_roastery_idx on access_request (roastery_id);
alter table access_request enable row level security;
-- Answers go through the server, because letting somebody in also writes to both people.
grant select on access_request to eb_app;
grant select, insert, update, delete on access_request to eb_system;
create policy system_all on access_request for all to eb_system using (true) with check (true);
create policy owner_read on access_request for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

create table ownership_transfer (
  -- "Hand over the roastery", Web 9.7
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  from_user    text not null,
  to_email     citext not null,
  token_hash   text not null unique,
  expires_at   timestamptz not null,
  accepted_at  timestamptz,
  cancelled_at timestamptz,
  created_at   timestamptz not null default now(),
  -- "You both get an email. Nothing changes until both say yes" (Web 9.7, 5.75). `accepted_at` is the yes of the new owner.
  confirmed_at timestamptz
);
create index ownership_transfer_roastery_idx on ownership_transfer (roastery_id);
alter table ownership_transfer enable row level security;
grant select (id, roastery_id, to_email, expires_at, accepted_at, cancelled_at, created_at) on ownership_transfer to eb_app;
grant select, insert, update, delete on ownership_transfer to eb_system;
create policy system_all on ownership_transfer for all to eb_system using (true) with check (true);
create policy owner_read on ownership_transfer for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- "Let Mike look at my numbers until tonight" (Web 18.6). Without a row that is still running, nobody at Eight Blocks can open a roastery's
-- numbers. An owner gives it and can take it back. The page says "until tonight", so more than a day is refused here.
create table support_access (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  granted_by  text not null,
  granted_at  timestamptz not null default now(),
  until_at    timestamptz not null,
  revoked_at  timestamptz,
  check ((until_at > granted_at) and (until_at <= (granted_at + '1 day'::interval)))
);
create index support_access_roastery_idx on support_access (roastery_id, until_at);
alter table support_access enable row level security;
-- "Let one of us look until tonight": the moment it began is written by the same clock that says when it ends. Before, the beginning came
-- from the database and the end from us, and a day on the edge could be refused.
grant select on support_access to eb_app;
grant insert (roastery_id, granted_by, granted_at, until_at) on support_access to eb_app;
grant update (revoked_at) on support_access to eb_app;
grant select on support_access to eb_system;
create policy system_all on support_access for all to eb_system using (true) with check (true);
create policy owner_read on support_access for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
create policy owner_gives on support_access for insert to eb_app
  with check (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]) and granted_by = (select app_user_id()));
create policy owner_takes_back on support_access for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- License papers are not public. The team sees its own, only our side decides.
create table roastery_license (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  kind         text not null check (kind in ('retail_food', 'wholesale_food', 'renewal_receipt', 'organic')),
  number       text not null,
  file_key     text not null,
  -- empty: the paper names no end
  valid_until  date,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_note text,
  decided_at   timestamptz,
  created_at   timestamptz not null default now(),
  constraint roastery_license_receipt_names_the_end check (kind <> 'renewal_receipt' or valid_until is not null)
);
create index roastery_license_roastery_idx on roastery_license (roastery_id, created_at);
alter table roastery_license enable row level security;
-- Papers and money: owners and managers read their own. Staff never see money.
grant select (id, roastery_id, kind, number, valid_until, status, decided_note, decided_at, created_at) on roastery_license to
  eb_app;
grant select, insert, update, delete on roastery_license to eb_system;
grant select (roastery_id, kind, valid_until, status) on roastery_license to eb_numbers;
create policy system_all on roastery_license for all to eb_system using (true) with check (true);
create policy manager_read on roastery_license for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on roastery_license for select to eb_numbers using (true);

-- The agreement, each version with its first day (Web 6.7). A new one starts 30 days after our letter (5.27) at the earliest. From that day
-- a shop that has not signed it takes no new orders.
create table agreement_version (
  version    text primary key,
  -- As in `terms_change`.
  id         uuid not null unique default gen_random_uuid(),
  starts_on  date not null unique,
  -- the full text
  file_key   text not null,
  -- what is different, in plain words, for the letter and the page
  changes    text[] not null default '{}',
  -- our letter. Empty only for the first version
  told_at    timestamptz,
  created_at timestamptz not null default now(),
  constraint agreement_needs_notice check (starts_on >= (told_at at time zone 'UTC')::date + 30),
  constraint agreement_says_what_changes check (told_at is null or cardinality(changes) > 0)
);
create unique index agreement_first_idx on agreement_version ((told_at is null)) where told_at is null;
alter table agreement_version enable row level security;
grant select on agreement_version to eb_app;
grant select, insert, update, delete on agreement_version to eb_system;
create policy system_all on agreement_version for all to eb_system using (true) with check (true);
create policy public_read on agreement_version for select to eb_app using (true);

create table roastery_agreement (
  id              uuid primary key default gen_random_uuid(),
  roastery_id     uuid not null references roastery (id) on delete cascade,
  version         text not null references agreement_version (version),
  signed_by       text not null,
  signed_name     text not null,
  signed_title    text not null,
  signed_at       timestamptz not null default now(),
  -- What the page said about fees at that moment, so it can be proven: the plan, and for how many months from the opening day. No months:
  -- it does not end. The offer is `planToOffer` (core).
  fee_plan_id     uuid not null references fee_plan (id),
  fee_plan_months smallint check (fee_plan_months between 1 and 60)
);
-- A roastery is sold, or a shop that had left comes back, and its owner signs the agreement. The one before had signed the same version,
-- and the database allowed each version once for a shop: the new owner could not sign, so the shop could not sell. Every signature stays,
-- because it is a proof, and one of them counts.
create index roastery_agreement_shop_idx on roastery_agreement (roastery_id, signed_at desc);
create index roastery_agreement_plan_idx on roastery_agreement (fee_plan_id);
create index roastery_agreement_version_idx on roastery_agreement (version);
alter table roastery_agreement enable row level security;
grant select on roastery_agreement to eb_app;
grant select, insert, update, delete on roastery_agreement to eb_system;
create policy system_all on roastery_agreement for all to eb_system using (true) with check (true);
create policy manager_read on roastery_agreement for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

create table roastery_notice (
  -- "Stop selling here", Web 9.6
  roastery_id    uuid primary key references roastery (id) on delete cascade,
  given_by       text not null,
  given_at       timestamptz not null default now(),
  last_order_on  date not null,
  remove_listing boolean not null default false,
  feedback       text,
  withdrawn_at   timestamptz,
  -- "Send me my customers, orders and statements as files" (Web 9.6).
  send_files     boolean not null default true,
  -- A notice can come from us, with a reason. Then only we take it back.
  by_us          boolean not null default false,
  because        text check (char_length(because) between 3 and 2000),
  constraint our_notice_says_why check (not by_us or because is not null)
);
alter table roastery_notice enable row level security;
grant select on roastery_notice to eb_app;
grant select, insert, update, delete on roastery_notice to eb_system;
create policy system_all on roastery_notice for all to eb_system using (true) with check (true);
create policy owner_read on roastery_notice for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- "Send it to us and open" (Web 6.9, 6.21, 10.8). We look once. On the chosen day a clock job opens the shop, if we said yes and the
-- license and the agreement are there.
create table opening_check (
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  sent_by        text not null,
  sent_at        timestamptz not null default now(),
  opens_at       timestamptz not null,
  answer         text check (answer in ('yes', 'change')),
  what_to_change text check (char_length(what_to_change) <= 1000),
  answered_by    text,
  answered_at    timestamptz,
  check ((answer is null) = (answered_at is null)),
  constraint opening_check_check1 check (answer is distinct from 'change' or what_to_change is not null),
  constraint opening_check_check2 check (opens_at > sent_at)
);
create unique index opening_check_waiting_idx on opening_check (roastery_id) where answer is null;
create index opening_check_roastery_idx on opening_check (roastery_id);
alter table opening_check enable row level security;
-- An owner or manager asks us to open the shop and reads our answer. Only we write the answer.
grant select (id, roastery_id, sent_by, sent_at, opens_at, answer, what_to_change, answered_at) on opening_check to eb_app;
grant insert (roastery_id, sent_by, opens_at) on opening_check to eb_app;
grant select, insert, update, delete on opening_check to eb_system;
create policy system_all on opening_check for all to eb_system using (true) with check (true);
create policy manager_read on opening_check for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_ask on opening_check for insert to eb_app
  with check (sent_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- "Is this still right?" Once a year, in January, before the tax forms are made (Web 5.80, 9.9). The law asks it of marketplaces for
-- sellers with 200 sales and $5,000 a year (15 U.S.C. 45f). We ask every shop that takes orders. Ten days, a second letter, ten more days,
-- then new orders wait (mayTakeOrders).
create table details_check (
  roastery_id    uuid not null references roastery (id) on delete cascade,
  year           smallint not null check (year between 2027 and 2100),
  asked_at       timestamptz not null default now(),
  asked_again_at timestamptz,
  answered_at    timestamptz,
  answered_by    text,
  changed        text[] not null default '{}' check (changed <@ array['name', 'address', 'phone', 'email', 'tax_number', 'bank', 'license']),
  primary key (roastery_id, year),
  check (asked_again_at > asked_at),
  constraint details_check_check1 check ((answered_at is null) = (answered_by is null))
);
alter table details_check enable row level security;
-- An owner answers once a year, with their own name on it. The answer stays.
grant select on details_check to eb_app;
grant update (answered_at, answered_by, changed) on details_check to eb_app;
grant select, insert, update, delete on details_check to eb_system;
create policy system_all on details_check for all to eb_system using (true) with check (true);
create policy manager_read on details_check for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy owner_answers on details_check for update to eb_app
  using (answered_at is null and roastery_id = any ((select app_roastery_ids('owner'))::uuid[]))
  with check (answered_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- A set-up that stopped halfway gets two friendly letters, and no third (Web 5.39). `seen` is a fingerprint of all that somebody types,
-- sends or signs on the way to the opening, so any step starts the days again.
create table setup_quiet (
  roastery_id    uuid primary key references roastery (id) on delete cascade,
  seen           text not null,
  since          date not null,
  letters        smallint not null default 0 check (letters between 0 and 2),
  last_letter_on date,
  check ((letters = 0) = (last_letter_on is null))
);
alter table setup_quiet enable row level security;
grant select, insert, update, delete on setup_quiet to eb_system;
create policy system_all on setup_quiet for all to eb_system using (true) with check (true);

-- "Tell me when" and "Would you want that?" (Web 8.22 and 18.6): how many roasteries ask for a thing.
create table feature_interest (
  roastery_id uuid not null references roastery (id) on delete cascade,
  feature     text not null check (feature in ('shopify', 'square', 'bank', 'sell_goods')),
  asked_by    text not null,
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  primary key (roastery_id, feature)
);
alter table feature_interest enable row level security;
grant select, insert, delete on feature_interest to eb_app;
grant select, insert, update, delete on feature_interest to eb_system;
create policy system_all on feature_interest for all to eb_system using (true) with check (true);
create policy manager_all on feature_interest for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]) and asked_by = (select app_user_id()));

-- How a shop stands, worked out every night from its orders (`standingOf`). `stands` is what the lists of coffees ask: behind the others
-- after two bad months, and only for its own customers after three. In the first shops of a city it stays `with_others`, and one of us
-- calls instead.
create table shop_standing (
  roastery_id uuid primary key references roastery (id) on delete cascade,
  standing    text not null check (standing in ('too_new', 'good', 'warned', 'behind', 'hidden')),
  since       date not null,
  stands      text not null default 'with_others' check (stands in ('with_others', 'behind', 'hidden')),
  counted_on  date not null,
  constraint a_place_has_a_reason check (stands = 'with_others' or stands = standing)
);
alter table shop_standing enable row level security;
-- A list has to know who stands behind. Why is between the shop and us.
grant select (roastery_id, stands) on shop_standing to eb_app;
grant select, insert, update, delete on shop_standing to eb_system;
create policy system_all on shop_standing for all to eb_system using (true) with check (true);
create policy everybody_reads_the_place on shop_standing for select to eb_app using (true);

-- "We remember this for next time": which column is the price, and that "lg" means 2 lb.
create table import_memory (
  roastery_id uuid not null references roastery (id) on delete cascade,
  kind        text not null check (kind in ('catalog', 'sales', 'roast_log', 'bank')),
  source      text not null,
  columns     jsonb not null default '{}',
  names       jsonb not null default '{}',
  updated_at  timestamptz not null default now(),
  primary key (roastery_id, kind, source)
);
alter table import_memory enable row level security;
grant select, insert, update, delete on import_memory to eb_app;
grant select, insert, update, delete on import_memory to eb_system;
create policy system_all on import_memory for all to eb_system using (true) with check (true);
create policy manager_all on import_memory for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- ---------------------------------------------------------------------------
-- The list of roasteries, also of those that do not sell here
-- ---------------------------------------------------------------------------

create table listing (
  id                            uuid primary key default gen_random_uuid(),
  slug                          text not null,
  name                          text not null,
  status                        text not null default 'public_info' check (status in ('draft', 'prepared', 'public_info', 'roastery_confirmed', 'orderable', 'removed')),
  roastery_id                   uuid unique references roastery (id),
  website_url                   text,
  street                        text,
  city                          text,
  region                        text not null,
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
  -- internal only, never rendered
  contact_email                 citext,
  verified_on                   date,
  verified_by                   text check (verified_by in ('auto', 'desk', 'roastery')),
  source_note                   text,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),
  -- Listings belong to a market. Slugs are unique inside a market.
  market_id                     uuid not null references market (id),
  -- Facts everybody can see live on the listing, for pages with and without an owner, so there is one place to change them. We also call
  -- this number to check a claim.
  phone                         text,
  instagram                     text,
  -- A page that was taken down stays on a private list, so that nobody adds it again by mistake (5.40).
  removed_at                    timestamptz,
  removed_by                    text,
  removed_because               text check (char_length(removed_because) <= 500),
  -- For us: what is missing, or what somebody said on the phone.
  our_note                      text check (char_length(our_note) <= 1000),
  constraint listing_market_slug_key unique (market_id, slug),
  check (status <> 'orderable' or roastery_id is not null),
  constraint listing_check1 check (price_high_cents is null or price_low_cents is null or price_high_cents >= price_low_cents),
  constraint listing_removed_has_a_day check ((status = 'removed') = (removed_at is not null)),
  constraint listing_draft_is_nobodys check (status <> 'draft' or roastery_id is null),
  constraint listing_prepared_has_a_shop check (status <> 'prepared' or roastery_id is not null)
);
-- Directory: "roasters in this market", and the map's bounding-box query.
create index listing_market_status_idx on listing (market_id, status);
create index listing_geo_idx on listing (market_id, lat, lng) where status <> 'removed';
create index listing_neighborhood_idx on listing (neighborhood_id) where neighborhood_id is not null;
alter table listing enable row level security;
-- Listing: public unless removed. contact_email and source_note are internal and are not in the column list, so eb_app cannot read them at
-- all.
grant select (id, slug, name, status, roastery_id, website_url, street, city, region, postal_code, lat, lng, neighborhood_id,
  hours, sells_online, pickup_offered, free_shipping_threshold_cents, price_low_cents, price_high_cents, roast_note, verified_on,
  verified_by, created_at, updated_at, market_id, phone, instagram) on listing to eb_app;
grant update (name, website_url, street, city, region, postal_code, hours, sells_online, pickup_offered,
  free_shipping_threshold_cents, price_low_cents, price_high_cents, roast_note, updated_at, phone, instagram) on listing to
  eb_app;
grant select, insert, update, delete on listing to eb_system;
grant select (id, roastery_id, city, region, postal_code) on listing to eb_numbers;
create policy system_all on listing for all to eb_system using (true) with check (true);
create policy manager_update on listing for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on listing for select to eb_numbers using (roastery_id is not null);
create policy public_read on listing for select to eb_app
  using (status not in ('draft', 'removed', 'prepared')
  or (status = 'prepared' and roastery_id = any ((select app_roastery_ids('member'))::uuid[])));

create function listing_waits_for_us() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  claimed timestamptz;
  days    integer;
  sells   boolean;
begin
  select r.claimed_at, m.claim_protected_days, r.status = 'active' into claimed, days, sells
  from roastery r join market m on m.id = r.market_id
  where r.id = new.roastery_id;
  if claimed is not null and now() < claimed + make_interval(days => days) then
    raise exception 'A new name, address or phone waits for our look in the first % days', days
      using errcode = 'insufficient_privilege', hint = 'Write a page_change instead';
  end if;
  if sells then
    insert into page_change (listing_id, field, old_value, new_value, asked_by, already_live)
    select new.id, c.field, to_jsonb(coalesce(c.before, '')), to_jsonb(coalesce(c.after, '')), app_user_id(), true
    from (values
      ('name', old.name, new.name),
      ('phone', old.phone, new.phone),
      ('address', concat_ws(', ', old.street, old.city, old.region, old.postal_code),
                  concat_ws(', ', new.street, new.city, new.region, new.postal_code))) c (field, before, after)
    where c.before is distinct from c.after
    on conflict (listing_id, field, already_live) where status = 'waiting'
      do update set new_value = excluded.new_value, asked_by = excluded.asked_by;
  end if;
  -- What they had wished for before this is not wanted anymore.
  delete from page_change c where c.listing_id = new.id and c.status = 'waiting' and not c.already_live
    and ((c.field = 'name' and old.name is distinct from new.name) or (c.field = 'phone' and old.phone is distinct from new.phone)
      or (c.field = 'address' and (old.street, old.city, old.postal_code) is distinct from (new.street, new.city, new.postal_code)));
  return new;
end $$;

-- SECURITY DEFINER hides who is asking inside the function, so the role is checked out here.
create trigger listing_waits_for_us
  before update on listing
  for each row when (
  current_user = 'eb_app'
  and (old.name, old.street, old.city, old.region, old.postal_code, old.phone)
  is distinct from (new.name, new.street, new.city, new.region, new.postal_code, new.phone))
  execute function listing_waits_for_us();
-- Two people can claim the same page in the same second. The first one has it, and the second cannot take it over. We can set a page back
-- to "nobody" and start again.
create function listing_keeps_its_roastery() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
begin
  raise exception 'This page belongs to a roastery already' using errcode = 'check_violation';
end $$;

create trigger listing_keeps_its_roastery before update of roastery_id on listing
  for each row when (old.roastery_id is not null and new.roastery_id is not null
  and old.roastery_id <> new.roastery_id)
  execute function listing_keeps_its_roastery();

-- Photos are only ever our own, used with permission, or uploaded by the roastery.
create table listing_photo (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references listing (id) on delete cascade,
  url          text not null,
  source       text not null check (source in ('own', 'permission', 'roastery_upload')),
  license_note text,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);
create index listing_photo_listing_idx on listing_photo (listing_id, sort_order);
alter table listing_photo enable row level security;
grant select, insert, update, delete on listing_photo to eb_app;
grant select, insert, update, delete on listing_photo to eb_system;
create policy system_all on listing_photo for all to eb_system using (true) with check (true);
create policy public_read on listing_photo for select to eb_app
  using (exists (select 1 from listing l where l.id = listing_id));
create policy manager_write on listing_photo for all to eb_app
  using (exists (select 1 from listing l
  where l.id = listing_id and l.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))
  with check (exists (select 1 from listing l
  where l.id = listing_id and l.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));

create table listing_claim (
  id              uuid primary key default gen_random_uuid(),
  listing_id      uuid not null references listing (id) on delete cascade,
  user_id         text not null,
  status          text not null default 'pending' check (status in (
    'pending', 'waiting_owner', 'approved', 'rejected', 'expired')),
  evidence_url    text,
  created_at      timestamptz not null default now(),
  decided_at      timestamptz,
  -- Claims: how they proved it, and the case where the page already has an owner.
  method          text check (method in (
    'email_code', 'phone_code', 'email_link', 'in_person', 'website_word', 'instagram', 'license')),
  code_hash       text,
  code_expires_at timestamptz,
  code_tries      smallint not null default 0,
  disputes_owner  boolean not null default false,
  decided_note    text,
  says            text not null default 'owner' check (says in ('owner', 'works_there')),
  -- what we look for on their website
  word            text,
  -- "Call me Friday at 9:00, when you open"
  call_at         timestamptz,
  settled_by      text,
  file_key        text,
  sent_to         text,
  person_name     text check (char_length(person_name) <= 80),
  -- The moment in which a machine or one of us said that the proof holds. The owner of the page may still be asked.
  proof_held_at   timestamptz,
  -- How many codes and calls went out, so that nobody lets us ring a shop all day.
  sends           smallint not null default 0,
  last_sent_at    timestamptz
);
create index listing_claim_listing_idx on listing_claim (listing_id);
create index listing_claim_user_idx on listing_claim (user_id);
alter table listing_claim enable row level security;
-- Claims: a signed-in user files one for themselves and sees only their own. The table was readable as a whole, and with it the hash of a
-- six-digit code. Somebody could have tried all the codes on their own computer. Now the owner of a claim sees only its state.
grant select (id, listing_id, user_id, status, created_at, decided_at, method, code_expires_at, code_tries, disputes_owner,
  decided_note, says, word, call_at, person_name, proof_held_at, sends, last_sent_at) on listing_claim to eb_app;
grant insert (listing_id, user_id, evidence_url, says) on listing_claim to eb_app;
grant select, insert, update, delete on listing_claim to eb_system;
create policy system_all on listing_claim for all to eb_system using (true) with check (true);
create policy own_read on listing_claim for select to eb_app using (user_id = (select app_user_id()));
create policy own_insert on listing_claim for insert to eb_app
  with check (user_id = (select app_user_id()));
alter table access_request add constraint access_request_claim_id_fkey foreign key (claim_id) references listing_claim (id) on delete cascade;

-- When we wrote, called or came by (Web 10.11, 10.12). So nobody gets the same email twice.
create table listing_contact (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listing (id) on delete cascade,
  how        text not null check (how in ('email', 'call', 'visit', 'instagram')),
  on_date    date not null,
  note       text check (char_length(note) <= 1000),
  by_whom    text not null,
  created_at timestamptz not null default now()
);
create index listing_contact_idx on listing_contact (listing_id, on_date desc);
alter table listing_contact enable row level security;
grant select, insert, update, delete on listing_contact to eb_system;
create policy system_all on listing_contact for all to eb_system using (true) with check (true);

-- "Something on this page is wrong" (Web 6.23). Anybody can say so.
create table listing_report (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listing (id) on delete cascade,
  kind       text not null check (kind in (
    'facts', 'closed_for_good', 'does_not_roast', 'old_price', 'remove_my_page')),
  body       text check (char_length(body) <= 1000),
  email      citext,
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  outcome    text,
  handled_by text,
  answer     text check (char_length(answer) <= 4000)
);
create index listing_report_open_idx on listing_report (created_at) where handled_at is null;
create index listing_report_listing_idx on listing_report (listing_id);
alter table listing_report enable row level security;
grant insert (listing_id, kind, body, email) on listing_report to eb_app;
grant select, insert, update, delete on listing_report to eb_system;
create policy system_all on listing_report for all to eb_system using (true) with check (true);
create policy anyone_insert on listing_report for insert to eb_app
  with check (exists (select 1 from listing l where l.id = listing_id));

-- "Add a roastery we do not have" (Web 6.13). One of us looks, and makes the page.
create table listing_suggestion (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 80),
  address     text not null check (char_length(address) between 5 and 200),
  web         text check (char_length(web) <= 200),
  person_name text not null check (char_length(person_name) <= 80),
  email       citext not null,
  created_at  timestamptz not null default now(),
  handled_at  timestamptz,
  -- The page we made of it, or null: we said no.
  listing_id  uuid references listing (id) on delete set null,
  answer      text check (char_length(answer) <= 500),
  handled_by  text
);
create index listing_suggestion_open_idx on listing_suggestion (created_at) where handled_at is null;
create index listing_suggestion_listing_idx on listing_suggestion (listing_id) where listing_id is not null;
alter table listing_suggestion enable row level security;
grant select, insert, update, delete on listing_suggestion to eb_system;
create policy system_all on listing_suggestion for all to eb_system using (true) with check (true);

-- A new name, address or phone. In the first days after a claim it waits for our look (Web 6.18, 5.72). Later it shows at once, and for a
-- shop that sells we check it within ten days (15 U.S.C. 45f).
create table page_change (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references listing (id) on delete cascade,
  field        text not null check (field in ('name', 'address', 'phone')),
  old_value    jsonb not null,
  new_value    jsonb not null,
  asked_by     text not null,
  already_live boolean not null default false,
  status       text not null default 'waiting' check (status in ('waiting', 'approved', 'refused')),
  decided_at   timestamptz,
  answer       text,
  created_at   timestamptz not null default now(),
  decided_by   text,
  check ((status = 'waiting') = (decided_at is null))
);
-- One that they wish for, and one that stands on the page already and nobody of us has checked.
create unique index page_change_waiting_idx on page_change (listing_id, field, already_live) where status = 'waiting';
create index page_change_listing_idx on page_change (listing_id);
alter table page_change enable row level security;
grant select on page_change to eb_app;
grant insert (listing_id, field, old_value, new_value, asked_by) on page_change to eb_app;
grant select, insert, update, delete on page_change to eb_system;
create policy system_all on page_change for all to eb_system using (true) with check (true);
create policy manager_read on page_change for select to eb_app
  using (exists (select 1 from listing l where l.id = listing_id
  and l.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));
create policy manager_ask on page_change for insert to eb_app
  with check (asked_by = (select app_user_id())
  and exists (select 1 from listing l where l.id = listing_id
  and l.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));

-- We visited, typed everything as a draft, and sent one button (Web 6.20 and 10.23).
create table prepared_shop (
  roastery_id uuid primary key references roastery (id) on delete cascade,
  prepared_by text not null,
  visited_on  date not null,
  sent_to     citext,
  message     text,
  sent_at     timestamptz,
  opened_at   timestamptz,
  -- {"page":"right","coffees":"changed",...}
  checked     jsonb not null default '{}',
  finished_at timestamptz,
  created_at  timestamptz not null default now(),
  -- The link in the email is signed, so nothing of it stands here. `opened_at`: its owner pressed the button. `finished_at`: the owner said
  -- "keep it" or signed, and the page is public with what stands in it.
  listing_id  uuid not null references listing (id) on delete cascade,
  person_name text check (char_length(person_name) between 1 and 80),
  sends       smallint not null default 0,
  constraint prepared_shop_is_sent_to_somebody check (sent_at is null or (sent_to is not null and person_name is not null)),
  constraint prepared_shop_is_opened_first check (finished_at is null or opened_at is not null)
);
create unique index prepared_shop_open_idx on prepared_shop (listing_id) where finished_at is null;
create index prepared_shop_waits_idx on prepared_shop (roastery_id) where opened_at is null;
create index prepared_shop_listing_idx on prepared_shop (listing_id);
alter table prepared_shop enable row level security;
grant select (roastery_id, visited_on, message, sent_at, opened_at, checked, finished_at) on prepared_shop to eb_app;
grant select, insert, update, delete on prepared_shop to eb_system;
create policy system_all on prepared_shop for all to eb_system using (true) with check (true);
create policy owner_read on prepared_shop for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- One row per thing a visitor did on a listing. Raw and append-only, so any report can be rebuilt later ("we sent you 37 visitors in
-- October"). visitor_key is a salted hash that changes every day: it counts distinct visitors within a day without identifying anyone or
-- following them across days. No IP address is stored.
create table listing_event (
  id          bigint generated always as identity primary key,
  listing_id  uuid not null references listing (id) on delete cascade,
  market_id   uuid not null references market (id),
  kind        text not null check (kind in (
    'view', 'outbound_click', 'notify_request', 'claim_started', 'nearby_roastery_click', 'directions_click',
    'qr_scan', 'link_open')),
  occurred_at timestamptz not null default now(),
  -- Changes every day, so nobody can be followed. It is on purpose that no column says who looked, not even for somebody who is signed in:
  -- the privacy page (11.10) promises it.
  visitor_key text
);
create index listing_event_listing_idx on listing_event (listing_id, occurred_at desc);
create index listing_event_market_kind_idx on listing_event (market_id, kind, occurred_at desc);
create index listing_event_old_idx on listing_event (occurred_at);
alter table listing_event enable row level security;
grant select, insert, delete on listing_event to eb_system;
create policy system_all on listing_event for all to eb_system using (true) with check (true);

-- After 13 months single views and clicks go, and what stays is a number for each day.
create table listing_day (
  listing_id uuid not null references listing (id) on delete cascade,
  day        date not null,
  kind       text not null,
  people     integer not null,
  primary key (listing_id, day, kind)
);
alter table listing_day enable row level security;
grant select, insert, update on listing_day to eb_system;
create policy system_all on listing_day for all to eb_system using (true) with check (true);

-- A picture or a paper is sent before the form that needs it. The form names the row, and only whoever sent the file can use it. A row that
-- nobody used is deleted after two days, with its file.
create table upload (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  kind        text not null check (kind in ('problem', 'evidence', 'coffee', 'shop', 'license', 'receipt', 'certificate')),
  -- a user, or "checkout:" and the payment of a guest
  sent_by     text not null,
  roastery_id uuid references roastery (id),
  created_at  timestamptz not null default now(),
  used_at     timestamptz
);
create index upload_unused_idx on upload (created_at) where used_at is null;
create index upload_roastery_idx on upload (roastery_id) where roastery_id is not null;
alter table upload enable row level security;
grant select, insert, update, delete on upload to eb_system;
create policy system_all on upload for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Who knows a roastery, and who wants to hear from it
-- ---------------------------------------------------------------------------

-- Who brought this customer to this roastery. First touch wins and is permanent.
create table customer_roastery_link (
  roastery_id    uuid not null references roastery (id) on delete cascade,
  customer_id    uuid not null references customer (id),
  source         text not null check (source in (
    'roastery_qr', 'roastery_link', 'roastery_list', 'platform')),
  first_touch_at timestamptz not null default now(),
  locked_at      timestamptz,
  primary key (roastery_id, customer_id)
);
create index customer_roastery_link_customer_idx on customer_roastery_link (customer_id);
create index customer_roastery_link_roastery_idx on customer_roastery_link (roastery_id, first_touch_at);
alter table customer_roastery_link enable row level security;
grant select on customer_roastery_link to eb_app;
grant select, insert, update, delete on customer_roastery_link to eb_system;
create policy system_all on customer_roastery_link for all to eb_system using (true) with check (true);
create policy own_read on customer_roastery_link for select to eb_app
  using (customer_id = (select k.id from customer k where k.user_id = app_user_id()));

-- Somebody at the counter can follow with only an email, and then hears before each roast and nothing else (Web 1.12). With the account that they
-- make later they follow by themselves, because both have the same row in `customer`.
create table roastery_follow (
  customer_id uuid not null references customer (id),
  roastery_id uuid not null references roastery (id) on delete cascade,
  roast_days  boolean not null default true,
  new_coffee  boolean not null default true,
  created_at  timestamptz not null default now(),
  primary key (customer_id, roastery_id)
);
create index roastery_follow_roastery_idx on roastery_follow (roastery_id);
alter table roastery_follow enable row level security;
grant select, insert, update, delete on roastery_follow to eb_app;
grant select, insert, update, delete on roastery_follow to eb_system;
create policy system_all on roastery_follow for all to eb_system using (true) with check (true);
create policy own_all on roastery_follow for all to eb_app
  using (customer_id = (select k.id from customer k where k.user_id = app_user_id()))
  with check (customer_id = (select k.id from customer k where k.user_id = app_user_id()));

-- ---------------------------------------------------------------------------
-- Coffees
-- ---------------------------------------------------------------------------

create table product (
  id                 uuid primary key default gen_random_uuid(),
  roastery_id        uuid not null references roastery (id) on delete cascade,
  slug               text not null,
  name               text not null,
  kind               text not null default 'coffee' check (kind in ('coffee', 'set')),
  status             text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  description        text,
  origin             text,
  process            text,
  variety            text,
  tasting_notes      text[] not null default '{}',
  roast_level        text check (roast_level in ('light', 'medium', 'dark')),
  import_source      text check (import_source in (
    'shopify_feed', 'shopify', 'square', 'squarespace', 'wix', 'woocommerce', 'csv', 'label_photo')),
  import_ref         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  flavor_family      text check (flavor_family in ('fruity_bright', 'chocolate_nutty', 'bold_dark')),
  producer           text,
  grown_at           text,
  sale_state         text not null default 'on_sale' check (sale_state in ('on_sale', 'sold_out', 'season_over')),
  sort_order         integer not null default 0,
  is_decaf           boolean not null default false,
  is_organic         boolean not null default false,
  organic_paper_id   uuid references roastery_license (id),
  is_flavored        boolean not null default false,
  ingredients        text,
  allergens          text,
  harvest            text,
  -- Days after the roast between which it tastes best.
  best_from_day      smallint check (best_from_day between 0 and 60),
  best_until_day     smallint check (best_until_day between 1 and 120),
  max_bags_per_roast integer check (max_bags_per_roast > 0),
  on_sale_from       date,
  on_sale_until      date,
  last_changed_by    text,
  -- The first day on sale. Followers hear of a new coffee the morning after it, once.
  published_at       timestamptz,
  -- In the app every coffee stands on a field of its own color, with its bag cut out of the picture (docs/decisions/0030). Null: the color
  -- follows from what it tastes of (`colorOf`). A word that this list does not have needs a migration, because an app that does not know it
  -- shows a plain field.
  color              text check (color in (
    'raspberry','currant','plum','rust','peach','blossom','mango','honey','straw','lemon','lime','sage',
    'caramel','hazelnut','cinnamon','cocoa','chocolate','smoke')),
  unique (roastery_id, slug),
  constraint product_published_coffee_has_flavor check (status <> 'published' or kind <> 'coffee' or flavor_family is not null),
  constraint product_best_days check (best_until_day is null or best_from_day is null or best_until_day > best_from_day),
  constraint product_sale_dates check (on_sale_until is null or on_sale_from is null or on_sale_until >= on_sale_from),
  -- Something added to the beans has to be listed. That is the law, not our taste.
  constraint product_flavored_lists_ingredients check ((status <> 'published') or (not is_flavored) or (coalesce(TRIM(BOTH from ingredients), '') <> '')),
  constraint product_organic_has_paper check (status <> 'published' or not is_organic or organic_paper_id is not null)
);
-- Re-importing the same source item updates the draft instead of duplicating it.
create unique index product_import_ref_idx
  on product (roastery_id, import_source, import_ref)
  where import_ref is not null;
-- Catalog: a roastery's published coffees, and a product's variants.
create index product_published_idx on product (roastery_id) where status = 'published';
create index product_flavor_idx on product (flavor_family) where status = 'published';
create index product_organic_paper_idx on product (organic_paper_id) where organic_paper_id is not null;
alter table product enable row level security;
-- Catalog: published coffees of a visible roastery are public; the team sees and edits all.
grant select, insert, update, delete on product to eb_app;
grant select, insert, update, delete on product to eb_system;
grant select on product to eb_numbers;
create policy system_all on product for all to eb_system using (true) with check (true);
create policy team_read on product for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_insert on product for insert to eb_app
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy team_update on product for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_delete on product for delete to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
-- Coffees of a page that does not sell are not shown, even if somebody published them.
create policy public_read on product for select to eb_app
  using (status = 'published'
  and exists (select 1 from roastery r where r.id = roastery_id and r.status in ('active', 'paused')));
create policy job_read on product for select to eb_numbers using (true);
-- The names of coffees, also of drafts and old ones, so a list of sales can be read.
create policy numbers_read on product for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));

-- A writer that knows the time says it, such as a use case with its own clock. Everybody else gets the time of now.
create function remember_who_changed() returns trigger language plpgsql as $$
begin
  if new.updated_at is not distinct from old.updated_at then new.updated_at := now(); end if;
  new.last_changed_by := coalesce(nullif(current_setting('app.user_id', true), ''), 'system');
  return new;
end $$;

create trigger remember_who_changed before update on product
  for each row execute function remember_who_changed();
create function remember_when_published() returns trigger
  language plpgsql
  as $$
begin
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;

create trigger remember_when_published before insert or update of status on product
  for each row execute function remember_when_published();
-- Column rights belong to a database role, and staff and owners share one. So a trigger looks at what changed. It covers every way in: the
-- screens, the app, an import, a mistake in our code.
create function staff_only_marks_stock() returns trigger
  language plpgsql
  as $$
declare
  shop uuid;
  free text[];
begin
  if tg_table_name = 'product' then
    shop := old.roastery_id;
    free := '{sale_state,updated_at,last_changed_by}';
  else
    select p.roastery_id into shop from product p where p.id = old.product_id;
    free := '{available,ready_quantity,ready_roasted_on}';
  end if;
  if shop = any (app_roastery_ids('manager')) or to_jsonb(old) - free = to_jsonb(new) - free then
    return new;
  end if;
  raise exception 'Only an owner can change this' using errcode = 'insufficient_privilege';
end $$;

create trigger staff_only_marks_stock before update on product
  for each row when (current_user = 'eb_app') execute function staff_only_marks_stock();

create table product_variant (
  id               uuid primary key default gen_random_uuid(),
  product_id       uuid not null references product (id) on delete cascade,
  size_label       text not null,
  grams            integer check (grams > 0),
  price_cents      integer not null check (price_cents > 0),
  available        boolean not null default true,
  -- Roast-to-order needs no stock. Ready stock is a count of bags already roasted, with the date they were roasted. When the count is zero
  -- the variant is roast-to-order only.
  ready_quantity   integer not null default 0 check (ready_quantity >= 0),
  ready_roasted_on date,
  -- The grind is chosen for each bag of an order. A size only says which ones it offers.
  grinds           text[] not null default '{whole_bean}' check (grinds <> '{}' and grinds <@ '{whole_bean,drip,espresso,french_press}'::text[]),
  sort_order       integer not null default 0,
  constraint product_variant_ready_has_date check (ready_quantity = 0 or ready_roasted_on is not null)
);
create index product_variant_product_idx on product_variant (product_id);
create index product_variant_ready_idx on product_variant (ready_roasted_on) where ready_roasted_on is not null;
alter table product_variant enable row level security;
grant select, insert, update, delete on product_variant to eb_app;
grant select, insert, update, delete on product_variant to eb_system;
grant select on product_variant to eb_numbers;
create policy system_all on product_variant for all to eb_system using (true) with check (true);
create policy public_read on product_variant for select to eb_app
  using (exists (select 1 from product p where p.id = product_id));
create policy team_read on product_variant for select to eb_app
  using (exists (select 1 from product p where p.id = product_id
  and p.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));
create policy manager_insert on product_variant for insert to eb_app
  with check (exists (select 1 from product p where p.id = product_id
  and p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));
create policy team_update on product_variant for update to eb_app
  using (exists (select 1 from product p where p.id = product_id
  and p.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])))
  with check (exists (select 1 from product p where p.id = product_id
  and p.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));
create policy manager_delete on product_variant for delete to eb_app
  using (exists (select 1 from product p where p.id = product_id
  and p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));
create policy job_read on product_variant for select to eb_numbers using (true);

create function remember_price_change() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  insert into price_change (product_variant_id, roastery_id, old_cents, new_cents, changed_by)
  select new.id, p.roastery_id, old.price_cents, new.price_cents, nullif(current_setting('app.user_id', true), '')
  from product p where p.id = new.product_id;
  return null;
end $$;

create trigger remember_price_change
  after update of price_cents on product_variant
  for each row when (old.price_cents is distinct from new.price_cents)
  execute function remember_price_change();
create trigger staff_only_marks_stock before update on product_variant
  for each row when (current_user = 'eb_app') execute function staff_only_marks_stock();

create table product_photo (
  id                 uuid primary key default gen_random_uuid(),
  product_id         uuid not null references product (id) on delete cascade,
  file_key           text not null,
  alt                text not null,
  sort_order         integer not null default 0,
  source             text not null default 'roastery' check (source in ('roastery', 'our_visit', 'import')),
  status             text not null default 'ready' check (status in ('ready', 'turned_away')),
  turned_away_reason text check (turned_away_reason in ('text_in_picture', 'not_yours', 'too_small', 'not_coffee')),
  -- The bag alone, on nothing. Null: not cut out yet, or it cannot be, and then a drawn bag stands there.
  cut_key            text,
  cut_tried          boolean not null default false,
  constraint product_photo_says_why check ((status = 'turned_away') = (turned_away_reason is not null)),
  constraint product_photo_cut_was_tried check (cut_key is null or cut_tried)
);
create index product_photo_to_cut on product_photo (id) where not cut_tried;
-- Coffees and their pages
create index product_photo_product_idx on product_photo (product_id, sort_order);
alter table product_photo enable row level security;
grant select, insert, update, delete on product_photo to eb_app;
grant select, insert, update, delete on product_photo to eb_system;
create policy system_all on product_photo for all to eb_system using (true) with check (true);
create policy manager_write on product_photo for all to eb_app
  using (exists (select 1 from product p where p.id = product_id
  and p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))
  with check (exists (select 1 from product p where p.id = product_id
  and p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));
-- A photo we turned away is for the shop to replace, not for customers to see.
create policy public_read on product_photo for select to eb_app
  using (status = 'ready' and exists (select 1 from product p where p.id = product_id));

-- Days the roastery roasts, and the local cutoff for getting into that roast.
create table roast_schedule (
  id                     uuid primary key default gen_random_uuid(),
  roastery_id            uuid not null references roastery (id) on delete cascade,
  weekday                smallint not null check (weekday between 0 and 6),
  cutoff_local           time not null,
  cutoff_days_before     smallint not null default 1 check (cutoff_days_before between 0 and 6),
  pickup_days_after      smallint not null default 1 check (pickup_days_after between 0 and 6),
  pickup_from_local      time not null default '10:00:00'::time without time zone,
  max_bags               integer check (max_bags > 0),
  every_weeks            smallint not null default 1 check (every_weeks in (1, 2)),
  -- fixes which weeks, when it is every other week
  first_on               date,
  boxes_leave_days_after smallint not null default 1 check (boxes_leave_days_after between 0 and 6),
  boxes_leave_local      time,
  unique (roastery_id, weekday),
  constraint roast_schedule_other_week check (every_weeks = 1 or first_on is not null)
);
alter table roast_schedule enable row level security;
-- Roast days and pickup hours: visible wherever the roastery is, edited by managers.
grant select, insert, update, delete on roast_schedule to eb_app;
grant select, insert, update, delete on roast_schedule to eb_system;
grant select on roast_schedule to eb_numbers;
create policy system_all on roast_schedule for all to eb_system using (true) with check (true);
create policy public_read on roast_schedule for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy manager_write on roast_schedule for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on roast_schedule for select to eb_numbers using (true);

-- Which roast days a coffee is part of. No coffee is ever sold without a date.
create table product_roast_day (
  product_id        uuid not null references product (id) on delete cascade,
  roast_schedule_id uuid not null references roast_schedule (id) on delete cascade,
  primary key (product_id, roast_schedule_id)
);
create index product_roast_day_schedule_idx on product_roast_day (roast_schedule_id);
alter table product_roast_day enable row level security;
grant select, insert, update, delete on product_roast_day to eb_app;
grant select, insert, update, delete on product_roast_day to eb_system;
grant select on product_roast_day to eb_numbers;
create policy system_all on product_roast_day for all to eb_system using (true) with check (true);
create policy public_read on product_roast_day for select to eb_app
  using (exists (select 1 from product p where (p.id = product_roast_day.product_id)));
create policy manager_write on product_roast_day for all to eb_app
  using (exists (select 1 from product p where ((p.id = product_roast_day.product_id) and (p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))))
  with check (exists (select 1 from product p where ((p.id = product_roast_day.product_id) and (p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))));
create policy job_read on product_roast_day for select to eb_numbers using (true);

create table brew_recipe (
  -- Web 8.15. The app turns the steps into a timer.
  product_id uuid not null references product (id) on delete cascade,
  method     text not null check (method in ('v60', 'chemex', 'french_press', 'aeropress', 'espresso', 'drip', 'cold_brew')),
  coffee_g   numeric(5,1) not null check (coffee_g > 0),
  water_g    integer not null check (water_g > 0),
  water_c    numeric(4,1) check (water_c between 1 and 100),
  grind      text check (grind in ('fine', 'medium_fine', 'medium', 'coarse')),
  -- [{at_s, pour_to_g, text}]
  steps      jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (product_id, method)
);
alter table brew_recipe enable row level security;
grant select, insert, update, delete on brew_recipe to eb_app;
grant select, insert, update, delete on brew_recipe to eb_system;
create policy system_all on brew_recipe for all to eb_system using (true) with check (true);
create policy public_read on brew_recipe for select to eb_app
  using (exists (select 1 from product p where (p.id = brew_recipe.product_id)));
create policy manager_write on brew_recipe for all to eb_app
  using (exists (select 1 from product p where ((p.id = brew_recipe.product_id) and (p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))))
  with check (exists (select 1 from product p where ((p.id = brew_recipe.product_id) and (p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))));

create table product_set_item (
  -- Web 8.21
  set_id     uuid not null references product (id) on delete cascade,
  product_id uuid not null references product (id),
  grams      integer not null check (grams > 0),
  sort_order integer not null default 0,
  primary key (set_id, product_id),
  check (set_id <> product_id)
);
create index product_set_item_product_idx on product_set_item (product_id);
alter table product_set_item enable row level security;
grant select, insert, update, delete on product_set_item to eb_app;
grant select, insert, update, delete on product_set_item to eb_system;
grant select on product_set_item to eb_numbers;
create policy system_all on product_set_item for all to eb_system using (true) with check (true);
create policy public_read on product_set_item for select to eb_app
  using (exists (select 1 from product p where p.id = set_id));
create policy manager_write on product_set_item for all to eb_app
  using (exists (select 1 from product p where p.id = set_id
  and p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))
  -- Both the set and the coffee in it belong to the same shop.
  with check (exists (select 1 from product s join product c on c.roastery_id = s.roastery_id
  where s.id = set_id and c.id = product_id
  and s.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));
create policy job_read on product_set_item for select to eb_numbers using (true);

create table counter_item (
  -- Web 8.22: shown here, paid at the counter
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  name        text not null,
  price_cents integer not null check (price_cents > 0),
  -- "from $10"
  is_from     boolean not null default false,
  photo_key   text,
  shown       boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);
create index counter_item_roastery_idx on counter_item (roastery_id);
alter table counter_item enable row level security;
grant select, insert, update, delete on counter_item to eb_app;
grant select, insert, update, delete on counter_item to eb_system;
create policy system_all on counter_item for all to eb_system using (true) with check (true);
create policy public_read on counter_item for select to eb_app
  using (shown and exists (select 1 from roastery r where r.id = roastery_id));
create policy manager_write on counter_item for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- Every price change by itself, so an owner can later ask "what happened after I raised it?".
create table price_change (
  id                 bigint generated always as identity primary key,
  product_variant_id uuid not null references product_variant (id) on delete cascade,
  roastery_id        uuid not null references roastery (id) on delete cascade,
  old_cents          integer not null,
  new_cents          integer not null,
  changed_by         text,
  changed_at         timestamptz not null default now()
);
create index price_change_roastery_idx on price_change (roastery_id, changed_at desc);
create index price_change_variant_idx on price_change (product_variant_id);
alter table price_change enable row level security;
-- A price that was asked stays on record. And we cannot let ourselves into somebody's numbers.
grant select on price_change to eb_app;
grant select, insert on price_change to eb_system;
grant select on price_change to eb_numbers;
create policy system_all on price_change for all to eb_system using (true) with check (true);
create policy numbers_read on price_change for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy job_read on price_change for select to eb_numbers using (true);

create table import_job (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  source        text not null check (source in (
    'shopify_feed', 'shopify', 'square', 'squarespace', 'wix', 'woocommerce', 'csv', 'label_photo')),
  source_url    text,
  status        text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  created_count integer not null default 0,
  skipped_count integer not null default 0,
  error         text,
  created_by    text not null,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz,
  kind          text not null default 'catalog' check (kind in ('catalog', 'sales', 'roast_log')),
  file_key      text,
  unclear       jsonb not null default '[]'
);
create index import_job_roastery_idx on import_job (roastery_id, created_at desc);
alter table import_job enable row level security;
grant select on import_job to eb_app;
grant insert (roastery_id, source, source_url, created_by, kind, file_key) on import_job to eb_app;
grant select, insert, update, delete on import_job to eb_system;
create policy system_all on import_job for all to eb_system using (true) with check (true);
create policy team_read on import_job for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_insert on import_job for insert to eb_app
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]) and created_by = (select app_user_id()));

-- "Tell me when": a page opens for orders, back in stock, roastery back, area opens, a search finds something. One message, then the row is done.
create table waitlist (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in (
    'listing_opens', 'product_back', 'roastery_back', 'area_opens', 'region_ships', 'search_match', 'home_roaster')),
  listing_id  uuid references listing (id) on delete cascade,
  product_id  uuid references product (id) on delete cascade,
  roastery_id uuid references roastery (id) on delete cascade,
  -- ZIP, state or search words
  query       text,
  email       citext not null,
  created_at  timestamptz not null default now(),
  notified_at timestamptz,
  -- A search and "come to my area" are asked in one city, and the answer comes from there.
  market_id   uuid references market (id) on delete cascade,
  constraint waitlist_has_its_page check ((kind = 'listing_opens') = (listing_id is not null)),
  check ((kind = 'product_back') = (product_id is not null)),
  constraint waitlist_check1 check ((kind = 'roastery_back') = (roastery_id is not null)),
  constraint waitlist_has_words check (kind in ('listing_opens', 'product_back', 'roastery_back', 'home_roaster') or query is not null)
);
-- Asked twice is told once.
create unique index waitlist_open_idx on waitlist (kind, listing_id, product_id, roastery_id, market_id, query, email)
  nulls not distinct where notified_at is null;
create index waitlist_listing_idx on waitlist (listing_id) where listing_id is not null;
create index waitlist_market_idx on waitlist (market_id);
create index waitlist_product_idx on waitlist (product_id) where product_id is not null;
create index waitlist_roastery_idx on waitlist (roastery_id) where roastery_id is not null;
alter table waitlist enable row level security;
-- Anyone may ask to be told, or report a concern. Nobody on eb_app can read these back.
grant insert (kind, listing_id, product_id, roastery_id, query, email) on waitlist to eb_app;
grant select, insert, update, delete on waitlist to eb_system;
create policy system_all on waitlist for all to eb_system using (true) with check (true);
create policy anyone_insert on waitlist for insert to eb_app
  with check (listing_id is null or exists (select 1 from listing l where l.id = listing_id));

-- A few words to everybody who follows a shop (Web 13.2). Two in 30 days at most, so people keep reading them.
create table announcement (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  about       text not null check (about in ('new_coffee', 'just_roasted', 'closed_days')),
  product_id  uuid references product (id) on delete set null,
  body        text not null check (char_length(body) between 1 and 400),
  written_by  text not null,
  sent_at     timestamptz not null,
  -- how many people, filled in by the job that sends it
  sent_to     integer not null default 0 check (sent_to >= 0),
  -- News go out at eight in the morning with everything else of that morning, so nobody gets two messages a day. Until then they can be
  -- taken back. Only the server writes them: it checks the role, and its clock counts.
  goes_out_on date not null,
  went_out_at timestamptz,
  constraint only_what_went_out_was_read check (went_out_at is not null or sent_to = 0)
);
create index announcement_roastery_idx on announcement (roastery_id, sent_at desc);
create index announcement_product_idx on announcement (product_id) where product_id is not null;
alter table announcement enable row level security;
-- Owner and manager write the news. Nobody changes a word that went out.
grant select on announcement to eb_app;
grant select, insert, update, delete on announcement to eb_system;
create policy system_all on announcement for all to eb_system using (true) with check (true);
create policy manager_read on announcement for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

create function two_a_month() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('announcement ' || new.roastery_id, 0));
  if (select count(*) from announcement a
      where a.roastery_id = new.roastery_id and a.sent_at > new.sent_at - interval '30 days') >= 2 then
    raise exception 'two announcements in 30 days are the most' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger two_a_month before insert on announcement
  for each row execute function two_a_month();

-- ---------------------------------------------------------------------------
-- Roasting
-- ---------------------------------------------------------------------------

-- roast_schedule says "every Tuesday". A roast row is one real Tuesday: it can fill up, move, close, and be marked done. Orders point at
-- it, so moving a roast moves every order in it.
create table roast (
  id                uuid primary key default gen_random_uuid(),
  roastery_id       uuid not null references roastery (id) on delete cascade,
  roast_on          date not null,
  cutoff_at         timestamptz not null,
  pickup_from       timestamptz not null,
  max_bags          integer check (max_bags > 0),
  status            text not null default 'open' check (status in ('open', 'closed', 'roasted', 'cancelled')),
  moved_from        date,
  roasted_at        timestamptz,
  roasted_by        text,
  created_at        timestamptz not null default now(),
  roast_schedule_id uuid references roast_schedule (id) on delete set null,
  -- When the boxes of this roast leave the shop. "Did it leave?" and the arrival days count from here.
  boxes_leave_at    timestamptz,
  is_extra          boolean not null default false,
  move_reason       text check (move_reason in ('repair', 'illness', 'green_late', 'other')),
  move_note         text check (char_length(move_note) <= 500),
  -- A roast that does not happen stays as a row when an order still points at it, even one that was cancelled. When the hours changed,
  -- empty roasts were made anew, and such a day got none, without a word. And a roast that had moved came back on its old day in the next
  -- night. Now each says why it is off. called_off:  the shop said no. The day stays empty, unless the shop adds a roast by hand. moved:   
  --    it is on another day, or its bags went into another roast. The same. not_planned: the shop closed for some days, or its plan was
  -- another one. When the plan has this day (again), the roast is there again.
  off_because       text check (off_because in ('called_off', 'moved', 'not_planned')),
  -- "Later tonight": then we ask once more.
  ask_again_at      timestamptz,
  -- A shop says once at what hour its roasts are ready. On a single day its door can stay closed, or open later (`other_day`), and then
  -- nobody can come for them. So the roast is ready at the next hour at which somebody can. The hour that was planned stays written down,
  -- for the case that the door is open after all.
  pickup_was        timestamptz,
  unique (roastery_id, roast_on),
  check (cutoff_at < pickup_from),
  constraint roast_check1 check (status <> 'roasted' or roasted_at is not null),
  constraint roast_moved_says_why check (moved_from is null or move_reason is not null),
  constraint roast_is_off_for_a_reason check ((status = 'cancelled') = (off_because is not null))
);
comment on column roast.pickup_was is 'The planned hour, as long as the door is closed at it and `pickup_from` is a later one. Null: as planned.';
create index roast_open_idx on roast (roast_on, roastery_id) where status = 'open';
create index roast_schedule_idx on roast (roast_schedule_id) where roast_schedule_id is not null;
alter table roast enable row level security;
-- Who pressed "roasted" and how many bags fit are the team's business, not the public's. Customers see that a roast moved and what the shop
-- wrote about it, not that it is our "extra".
grant select (id, roastery_id, roast_on, cutoff_at, pickup_from, status, moved_from, roasted_at, created_at, roast_schedule_id,
  boxes_leave_at, is_extra, move_note, ask_again_at) on roast to eb_app;
grant select, insert, update, delete on roast to eb_system;
grant select on roast to eb_numbers;
create policy system_all on roast for all to eb_system using (true) with check (true);
create policy public_read on roast for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy job_read on roast for select to eb_numbers using (true);

create table roast_extra_line (
  -- orders from their own store, no commission (Web 7.4)
  id         uuid primary key default gen_random_uuid(),
  roast_id   uuid not null references roast (id) on delete cascade,
  product_id uuid not null references product (id),
  grams      integer not null check (grams > 0),
  note       text,
  added_by   text not null,
  created_at timestamptz not null default now(),
  -- What else goes into a roast besides the orders from here: their own website, standing wholesale orders, the shelf.
  place      text not null default 'shelf' check (place in ('website', 'wholesale', 'shelf')),
  -- Somebody has said that it is roasted, and for which day. Until then it can go into another roast.
  roasted_on      date,
  said_roasted_at timestamptz,
  constraint roast_extra_line_roasted_check check ((roasted_on is null) = (said_roasted_at is null))
);
create unique index roast_extra_line_once_idx on roast_extra_line (roast_id, product_id, place);
create index roast_extra_line_product_idx on roast_extra_line (product_id);
alter table roast_extra_line enable row level security;
-- Roasts are created, moved and closed by our side, because every change also writes to customers. The team sees them and adds its own
-- orders to the plan.
grant select, insert, update, delete on roast_extra_line to eb_app;
grant select, insert, update, delete on roast_extra_line to eb_system;
grant select on roast_extra_line to eb_numbers;
create policy system_all on roast_extra_line for all to eb_system using (true) with check (true);
create policy team_all on roast_extra_line for all to eb_app
  using (exists (select 1 from roast r where r.id = roast_id
  and r.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])))
  with check (added_by = (select app_user_id()) and exists (select 1 from roast r where r.id = roast_id
  and r.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));
create policy job_read on roast_extra_line for select to eb_numbers using (true);

create table roast_product (
  -- what an extra roast is for; the others follow product_roast_day
  roast_id   uuid not null references roast (id) on delete cascade,
  product_id uuid not null references product (id) on delete cascade,
  primary key (roast_id, product_id)
);
create index roast_product_product_idx on roast_product (product_id);
alter table roast_product enable row level security;
grant select on roast_product to eb_app;
grant select, insert, update, delete on roast_product to eb_system;
create policy system_all on roast_product for all to eb_system using (true) with check (true);
create policy public_read on roast_product for select to eb_app
  using (exists (select 1 from roast r where r.id = roast_id));

-- Nobody can order this coffee for this roast any more. For the next one it is there again, and nobody has to remember it.
create table roast_without (
  roast_id   uuid not null references roast (id) on delete cascade,
  product_id uuid not null references product (id) on delete cascade,
  set_by     text not null,
  set_at     timestamptz not null,
  primary key (roast_id, product_id)
);
create index roast_without_product_idx on roast_without (product_id);
alter table roast_without enable row level security;
grant select, insert, update, delete on roast_without to eb_app;
grant select, insert, update, delete on roast_without to eb_system;
create policy system_all on roast_without for all to eb_system using (true) with check (true);
-- What can be ordered is public, as the roasts are.
create policy public_read on roast_without for select to eb_app
  using (exists (select 1 from roast r where r.id = roast_id));
create policy team_write on roast_without for all to eb_app
  using (exists (select 1 from roast r where r.id = roast_id and r.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])))
  with check (exists (select 1 from roast r where r.id = roast_id and r.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));

-- How much of a coffee the plan wanted when its first batch went into the roaster (roasters 4.2, rule 16). If somebody changes the amounts
-- after that, what is weighed or roasted stays as it is, and only what is missing is divided anew.
create table roast_began (
  roast_id    uuid not null references roast (id) on delete cascade,
  -- A coffee of the shop, or a blend that only one café gets.
  coffee_id   uuid not null,
  roastery_id uuid not null references roastery (id) on delete cascade,
  -- Roasted, for everybody who gets some of it.
  grams       integer not null check (grams > 0),
  began_at    timestamptz not null,
  primary key (roast_id, coffee_id)
);
create index roast_began_shop_idx on roast_began (roastery_id);
alter table roast_began enable row level security;
grant select, insert on roast_began to eb_app;
grant select, insert, update, delete on roast_began to eb_system;
create policy system_all on roast_began for all to eb_system using (true) with check (true);
create policy team_all on roast_began for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

create table roaster_machine (
  -- four numbers, once
  roastery_id       uuid primary key references roastery (id) on delete cascade,
  name              text,
  largest_batch_lb  numeric(6,1) not null check (largest_batch_lb > 0),
  smallest_batch_lb numeric(6,1) not null check (smallest_batch_lb > 0),
  batches_an_hour   numeric(3,1) not null default 2 check (batches_an_hour > 0),
  batches_a_day     smallint not null default 10 check (batches_a_day > 0),
  updated_at        timestamptz not null default now(),
  check (smallest_batch_lb <= largest_batch_lb)
);
alter table roaster_machine enable row level security;
grant select, insert, update on roaster_machine to eb_app;
grant select, insert, update, delete on roaster_machine to eb_system;
grant select on roaster_machine to eb_numbers;
create policy system_all on roaster_machine for all to eb_system using (true) with check (true);
create policy team_read on roaster_machine for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_insert on roaster_machine for insert to eb_app
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_update on roaster_machine for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on roaster_machine for select to eb_numbers using (true);

-- A batch between its two weights. The green coffee is weighed, and it is in the roaster or waits for it. With the second weight it goes
-- into `roast_batch`, and the row goes. `is_checked`: a shop that types its weights elsewhere has only ticked it off.
create table batch_in_work (
  roast_id    uuid not null references roast (id) on delete cascade,
  product_id  uuid not null references product (id) on delete cascade,
  number      smallint not null check (number > 0),
  roastery_id uuid not null references roastery (id) on delete cascade,
  green_lb    numeric(6,2) check (green_lb > 0),
  is_checked  boolean not null default false,
  weighed_at  timestamptz not null,
  weighed_by  text not null,
  primary key (roast_id, product_id, number),
  constraint batch_in_work_says_something check (is_checked or green_lb is not null)
);
create index batch_in_work_roastery_idx on batch_in_work (roastery_id);
create index batch_in_work_product_idx on batch_in_work (product_id) where product_id is not null;
alter table batch_in_work enable row level security;
grant select, insert, update, delete on batch_in_work to eb_app;
grant select, insert, update, delete on batch_in_work to eb_system;
create policy system_all on batch_in_work for all to eb_system using (true) with check (true);
create policy team_all on batch_in_work for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

create table roast_batch (
  -- green in, roasted out
  id             uuid primary key default gen_random_uuid(),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  product_id     uuid not null references product (id) on delete cascade,
  roast_id       uuid references roast (id) on delete set null,
  batch_number   smallint not null default 1 check (batch_number > 0),
  roasted_at     timestamptz not null,
  green_lb       numeric(6,2) not null check (green_lb > 0),
  roasted_lb     numeric(6,2) not null check (roasted_lb >= 0),
  comes_from     text not null default 'typed' check (comes_from in ('typed', 'file')),
  -- the roast's id in Artisan or Cropster
  external_id    text,
  note           text check (char_length(note) <= 500),
  weighed_by     text not null,
  created_at     timestamptz not null default now(),
  -- Why it lost more than usual, in the words of whoever weighed it (roasters 4.5).
  because        text check (because in ('darker', 'scale', 'got_away')),
  -- It got away from them. Its green coffee is gone, and none of it is packed.
  got_away       boolean not null default false,
  -- Somebody has corrected a weight. What stood there before stays readable.
  was_green_lb   numeric(6,2),
  was_roasted_lb numeric(6,2),
  corrected_at   timestamptz,
  corrected_by   text,
  check (roasted_lb <= green_lb)
);
create index roast_batch_product_idx on roast_batch (roastery_id, product_id, roasted_at desc);
create unique index roast_batch_file_idx on roast_batch (roastery_id, external_id) where external_id is not null;
-- "House Espresso, batch 2 of 3" is saved once, or the green coffee would be used up twice.
create unique index roast_batch_typed_idx on roast_batch (roast_id, product_id, batch_number)
  where comes_from = 'typed' and roast_id is not null;
create index roast_batch_roast_idx on roast_batch (roast_id) where roast_id is not null;
create index roast_batch_coffee_idx on roast_batch (product_id);
alter table roast_batch enable row level security;
grant select, insert, update, delete on roast_batch to eb_app;
grant select on roast_batch to eb_numbers;
create policy team_read on roast_batch for select to eb_app
  using ((roastery_id = any ((select app_roastery_ids('staff'))::uuid[])) or (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[])));
create policy manager_write on roast_batch for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on roast_batch for select to eb_numbers using (true);
create policy staff_weigh on roast_batch for insert to eb_app
  with check (weighed_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy staff_correct on roast_batch for update to eb_app
  using (weighed_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (weighed_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create trigger same_roastery before insert or update on roast_batch
  for each row execute function same_roastery('product_id:product', 'roast_id:roast');

-- In which order a shop roasts its coffees. It stays for the next time.
create table roast_order (
  roastery_id uuid not null references roastery (id) on delete cascade,
  product_id  uuid not null references product (id) on delete cascade,
  place       smallint not null check (place > 0),
  primary key (roastery_id, product_id)
);
create index roast_order_product_idx on roast_order (product_id);
alter table roast_order enable row level security;
grant select, insert, update, delete on roast_order to eb_app;
grant select, insert, update, delete on roast_order to eb_system;
create policy system_all on roast_order for all to eb_system using (true) with check (true);
create policy team_all on roast_order for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

-- ---------------------------------------------------------------------------
-- When a shop is open
-- ---------------------------------------------------------------------------

create table pickup_window (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  weekday      smallint not null check (weekday between 0 and 6),
  opens_local  time not null,
  closes_local time not null,
  check (closes_local > opens_local)
);
create index pickup_window_roastery_idx on pickup_window (roastery_id);
alter table pickup_window enable row level security;
-- What else the job looks at: when they are open, until when the license holds, which town they are in.
grant select, insert, update, delete on pickup_window to eb_app;
grant select, insert, update, delete on pickup_window to eb_system;
grant select on pickup_window to eb_numbers;
create policy system_all on pickup_window for all to eb_system using (true) with check (true);
create policy public_read on pickup_window for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy manager_write on pickup_window for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on pickup_window for select to eb_numbers using (true);

create table closure (
  -- days off, Web 8.10
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  starts_on   date not null,
  ends_on     date not null,
  reason      text,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
-- Roasts
create index closure_roastery_idx on closure (roastery_id, ends_on);
alter table closure enable row level security;
grant select, insert, update, delete on closure to eb_app;
grant select, insert, update, delete on closure to eb_system;
grant select on closure to eb_numbers;
create policy system_all on closure for all to eb_system using (true) with check (true);
create policy public_read on closure for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy manager_write on closure for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on closure for select to eb_numbers using (true);

-- Closes earlier, opens later, does not open, or only has a sentence for this day. `opens` and `closes` null: as always.
create table other_day (
  roastery_id uuid not null references roastery (id) on delete cascade,
  day         date not null,
  is_closed   boolean not null default false,
  opens       smallint check (opens between 0 and 1439),
  closes      smallint check (closes between 1 and 1440),
  note        text check (char_length(note) between 1 and 200),
  set_by      text not null,
  set_at      timestamptz not null,
  primary key (roastery_id, day),
  constraint other_day_says_something check (is_closed or opens is not null or closes is not null or note is not null),
  constraint other_day_closed_has_no_hours check (not is_closed or (opens is null and closes is null)),
  constraint other_day_opens_before_it_closes check (opens is null or closes is null or opens < closes)
);
alter table other_day enable row level security;
-- Wherever the hours of a shop are read, this is read, too. Everybody on the shift can write it.
grant select, insert, update, delete on other_day to eb_app;
grant select, insert, update, delete on other_day to eb_system;
grant select on other_day to eb_numbers;
create policy system_all on other_day for all to eb_system using (true) with check (true);
create policy public_read on other_day for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy team_write on other_day for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy job_read on other_day for select to eb_numbers using (true);

-- ---------------------------------------------------------------------------
-- Buying
-- ---------------------------------------------------------------------------

create table promo_rule (
  id                            uuid primary key default gen_random_uuid(),
  code                          text not null unique,
  kind                          text not null check (kind = 'first_order_at_roastery'),
  amount_cents                  integer check (amount_cents > 0),
  percent_bps                   integer check (percent_bps between 1 and 10000),
  requires_platform_first_order boolean not null default true,
  cap_to_platform_fee           boolean not null default true,
  roastery_id                   uuid references roastery (id),
  active                        boolean not null default true,
  starts_at                     timestamptz not null default now(),
  ends_at                       timestamptz,
  -- A promotion can be limited to one market. Null means every market.
  market_id                     uuid references market (id),
  -- What somebody was given is worked out again when a bag of theirs is replaced, so a row that has counted stays as it was. Another amount
  -- is another row that begins where the one before ends.
  added_by                      text,
  constraint promo_rule_one_at_a_time exclude using gist (tstzrange(starts_at, ends_at) with &&) where ((active and (kind = 'first_order_at_roastery') and (market_id is null) and (roastery_id is null))),
  check ((amount_cents is null) <> (percent_bps is null)),
  constraint promo_rule_ends_after check (ends_at is null or ends_at >= starts_at)
);
create index promo_rule_market_idx on promo_rule (market_id) where market_id is not null;
create index promo_rule_roastery_idx on promo_rule (roastery_id) where roastery_id is not null;
alter table promo_rule enable row level security;
grant select, insert, update, delete on promo_rule to eb_system;
create policy system_all on promo_rule for all to eb_system using (true) with check (true);

create table points_policy (
  id                         uuid primary key default gen_random_uuid(),
  points_per_dollar_spent    integer not null default 1 check (points_per_dollar_spent >= 0),
  points_per_dollar_redeemed integer not null default 50 check (points_per_dollar_redeemed > 0),
  earn_on_zero_fee_orders    boolean not null default false,
  earn_on_discounted_orders  boolean not null default true,
  expiry_months              integer not null default 12 check (expiry_months > 0),
  effective_from             timestamptz not null default now(),
  -- A rule that has counted stays as it was: an order keeps the numbers of its day. Another one is a row of its own that begins on its
  -- first day. A point is always worth whole cents, or somebody would lose half a cent somewhere.
  decided_by                 text,
  decided_at                 timestamptz not null default now(),
  -- Both get points when the friend has the first coffee. How many is a rule like the others (Web 10.14). 0: nobody can invite.
  for_a_friend               integer not null check (for_a_friend between 0 and 1000),
  constraint a_point_is_whole_cents check (points_per_dollar_redeemed in (100, 50, 25, 20, 10)),
  constraint points_end_some_day check (expiry_months between 6 and 60)
);
create unique index points_policy_start_idx on points_policy (effective_from);
alter table points_policy enable row level security;
grant select, insert, update, delete on points_policy to eb_system;
create policy system_all on points_policy for all to eb_system using (true) with check (true);

-- One checkout = one payment. It holds one order per roastery.
create table checkout (
  id                       uuid primary key default gen_random_uuid(),
  -- Whoever paid. Null once they are forgotten.
  customer_id              uuid references customer (id),
  -- The account in whose list it stands. A guest who signs in with their address gets it then.
  user_id                  text,
  status                   text not null default 'open' check (status in ('open', 'paid', 'failed', 'expired')),
  stripe_payment_intent_id text unique,
  card_fingerprint         text,
  currency                 char(3) not null default 'usd',
  total_cents              integer not null default 0 check (total_cents >= 0),
  created_at               timestamptz not null default now(),
  paid_at                  timestamptz,
  number                   bigint not null default nextval('checkout_number') unique,
  -- What the customer asked for: sizes, pickup or box, name, address. The server prices it again before the card is charged. Emptied when
  -- the checkout is paid or over, because the orders hold what counts.
  wish                     jsonb,
  -- "Paid with Visa ending 6411"
  card_brand               text,
  card_last4               text check (card_last4 ~ '^[0-9]{4}$'),
  -- Cards that were refused. After five of them we stop (docs/JOBS_AND_MESSAGES.md, part 6).
  declines                 integer not null default 0 check (declines >= 0),
  -- A payment stays in our books when its customer is gone: they deleted their account, said "this order is not mine" (Web 5.2), or seven
  -- years are over. Before, the database refused a payment without anybody.
  forgotten_at             timestamptz,
  -- Points that somebody is paying with right now. Another window cannot spend them as well, and when nothing was paid in the end, they are
  -- free again with the checkout.
  points_held              integer not null default 0 check (points_held >= 0),
  -- Somebody has pressed "Pay", and the bank has not answered yet. Until then what they pay for stands still. Before, a second press in the
  -- same moment could work out the bag anew under the running payment, because somebody else had just bought the last one: the card was
  -- charged $83.66 for an order of $60.90.
  paying_since             timestamptz,
  bank_asks                boolean not null default false,
  constraint checkout_person foreign key (user_id) references auth_user (id),
  constraint checkout_has_somebody check (customer_id is not null or forgotten_at is not null),
  constraint only_an_account_has_points check (points_held = 0 or user_id is not null)
);
-- Customer: "my orders", and attaching a guest's checkouts once the email is verified.
create index checkout_user_idx on checkout (user_id, created_at desc) where user_id is not null;
create index checkout_points_held_idx on checkout (user_id) where points_held > 0 and status = 'open';
create index checkout_paying_idx on checkout (paying_since) where paying_since is not null;
create index checkout_paid_idx on checkout (paid_at desc) where paid_at is not null;
create index checkout_open_idx on checkout (created_at) where status = 'open';
create index checkout_customer_idx on checkout (customer_id) where customer_id is not null;
alter table checkout enable row level security;
-- Checkout: yours if you are signed in, or the one your receipt link points at. The card fingerprint and the payment provider's id are not
-- readable by eb_app.
grant select (id, user_id, customer_id, status, currency, total_cents, created_at, paid_at) on checkout to eb_app;
grant select, insert, update, delete on checkout to eb_system;
create policy system_all on checkout for all to eb_system using (true) with check (true);
create policy own_read on checkout for select to eb_app
  using (user_id = (select app_user_id()) or id = (select app_checkout_id()));

-- Whose a payment is can change: a guest signs in, corrects their address, or is forgotten. Its orders and the conversations about them follow.
create function checkout_propagate_whose() returns trigger
  language plpgsql
  as $$
begin
  update orders set user_id = new.user_id, customer_id = new.customer_id where checkout_id = new.id;
  update support_thread t
    set user_id = new.user_id, email = case when new.user_id is null then (select k.email from customer k where k.id = new.customer_id) end
    from orders o where o.checkout_id = new.id and t.order_id = o.id;
  return null;
end $$;

create trigger checkout_propagate_whose
  after update of user_id, customer_id on checkout
  for each row when (old.user_id is distinct from new.user_id or old.customer_id is distinct from new.customer_id)
  execute function checkout_propagate_whose();

create table orders (
  id                    uuid primary key default gen_random_uuid(),
  checkout_id           uuid not null references checkout (id),
  roastery_id           uuid not null references roastery (id),
  number                text not null unique,
  status                text not null default 'draft' check (status in ('draft', 'placed', 'scheduled', 'roasted', 'ready', 'shipped', 'fulfilled', 'expired', 'cancelled', 'refunded')),
  fulfillment           text not null check (fulfillment in ('pickup', 'shipping')),
  roast_date            date,
  pickup_code           text,
  ship_to               jsonb,
  shipping_address_hash text,
  tracking_number       text,
  subtotal_cents        integer not null check (subtotal_cents >= 0),
  shipping_cents        integer not null default 0 check (shipping_cents >= 0),
  tax_cents             integer not null default 0 check (tax_cents >= 0),
  discount_cents        integer not null default 0 check (discount_cents >= 0),
  total_cents           integer not null check (total_cents >= 0),
  acquisition           text not null check (acquisition in ('platform', 'roastery')),
  order_seq             text not null check (order_seq in ('first', 'repeat')),
  fee_bps               integer not null check (fee_bps between 0 and 10000),
  fee_cents             integer not null check (fee_cents >= 0),
  fee_snapshot          jsonb not null,
  points_earned         integer not null default 0 check (points_earned >= 0),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  -- Copies of the two of checkout. They let "my orders", "has bought here before" and the policies below use an index on orders instead of
  -- joining through checkout for every row. Two triggers keep them true, so the code cannot forget to.
  customer_id           uuid references customer (id),
  user_id               text,
  -- "Two trips" (Web 2.8) makes two orders at one roastery in one payment.
  part                  smallint not null default 1 check (part between 1 and 9),
  roast_id              uuid references roast (id),
  pickup_name           text,
  ready_at              timestamptz,
  hold_until            date,
  -- cancel or change before this moment
  change_until          timestamptz,
  fulfilled_at          timestamptz,
  -- "Arrives Apr 19 to 20", as we said it when the order was paid (orders/arrival.ts). Whether a box is three days late counts from here,
  -- also when the carrier changes its mind.
  arrives_from          date,
  arrives_until         date,
  points_used           integer not null default 0 check (points_used >= 0),
  -- What those points were worth on that day. We pay this part, like the first-order discount.
  points_cents          integer not null default 0 check (points_cents >= 0),
  -- The owner tries it out (Web 7.2, 7.22). Nobody pays, and it never counts.
  is_test               boolean not null default false,
  -- when it was paid
  placed_at             timestamptz,
  -- A gift may wait until the friend says where it goes. Any other box needs its address from the start, and nothing leaves without one.
  waits_for_address     boolean not null default false,
  -- The order that was paid. If the new bag goes wrong too, the next one still points here, because a refund can only belong to the order
  -- that holds the money.
  replaces_order_id     uuid,
  replaces_report_id    uuid,
  replaces_stop_id      uuid,
  -- Who carries it. order_transfer holds what the shop gets for it: its full price if the mistake was not its own, else our commission on
  -- the first bag.
  new_bag_on            text check (new_bag_on in ('roastery', 'platform')),
  tax_filed_by          text not null default 'roastery' check (tax_filed_by in ('roastery', 'eightblocks')),
  -- The rate this order was taxed at. Rates change on January 1 and July 1, and a refund gives back the old one.
  tax_rate_bps          integer check (tax_rate_bps between 0 and 2000),
  -- The customer could not have picked it up, so the postage was taxed with the coffee (`taxesPostage`).
  postage_is_taxed      boolean not null default false,
  -- Who pays the next label when the customer does not: the shop after a closed door, we after a mistake of the mail. Null: the customer
  -- has paid the postage, or the shop ships for free.
  label_on              text check (label_on in ('roastery', 'platform')),
  -- The day on which the box should leave. Without a scan by the next morning we ask the shop.
  leaves_on             date,
  -- What a customer was promised on the day of the order: how long a bag waits, how long they can report a problem. Another number in
  -- `market` counts for the next order.
  city_rules            jsonb not null default '{}',
  -- The points of an order are looked at once, ten minutes after somebody has the coffee. Also when none of them are left, because the
  -- money for the bags went back before.
  points_arrived_at     timestamptz,
  -- Whoever pays is the customer. Whoever drinks it is somebody else: nobody asks the giver whether it was good, and nothing runs out at
  -- their home.
  is_gift               boolean not null default false,
  ready_by              timestamptz,
  -- What the counter, the sticker and the page at the counter show in place of the name that somebody has typed: letters that the counter
  -- can read, or the number of the order in place of an insult.
  name_for_counter      text check (char_length(name_for_counter) between 1 and 100),
  hides_name            boolean not null default false,
  -- A bag that belongs to nobody any more is listed until somebody has taken it off the shelf.
  off_shelf_at          timestamptz,
  off_shelf_by          text,
  -- An order of this shop. For our books, our numbers and every standing it is a test order. Only the pages of its own shop show it like
  -- any other.
  is_sample             boolean not null default false,
  constraint orders_checkout_roastery_part_key unique (checkout_id, roastery_id, part),
  -- A new bag for one that went wrong (FLOWS.md, "A new bag"; packages/core/src/problems/new-bag.ts). It is an order of its own: same
  -- payment, same roastery, the next letter (EB-1042-C), and nothing to pay. So it stands in the roast plan and on the pack list, it gets
  -- its sticker and its label, somebody asks when nobody presses "Ready", and the customer follows it like any order.
  constraint orders_same_payment_key unique (id, checkout_id, roastery_id),
  constraint orders_replaces_fkey foreign key (replaces_order_id, checkout_id, roastery_id) references orders (id, checkout_id, roastery_id),
  constraint orders_arrival check (arrives_until >= arrives_from),
  constraint orders_points_are_worth_something check ((points_used = 0) = (points_cents = 0)),
  constraint orders_adds_up check (total_cents = subtotal_cents - discount_cents - points_cents + shipping_cents + tax_cents),
  constraint orders_test_is_free check (not is_test or (fee_cents = 0 and discount_cents = 0 and points_earned = 0 and points_used = 0)),
  constraint orders_paid_or_draft check ((status = 'draft') = (placed_at is null)),
  constraint ship_to_known check (fulfillment <> 'shipping' or ship_to is not null or waits_for_address),
  constraint no_box_without_address check (not waits_for_address or status not in ('shipped', 'fulfilled')),
  constraint orders_new_bag_is_free check (case when replaces_order_id is null
    then num_nonnulls(replaces_report_id, replaces_stop_id, new_bag_on) = 0
    else num_nonnulls(replaces_report_id, replaces_stop_id) = 1 and new_bag_on is not null
    and replaces_order_id <> id and not is_test
    and subtotal_cents = 0 and shipping_cents = 0 and tax_cents = 0 and discount_cents = 0
    and total_cents = 0 and fee_cents = 0 and points_used = 0 and points_earned = 0
    end),
  constraint orders_tax_has_a_rate check (tax_cents = 0 or tax_rate_bps is not null),
  constraint orders_sample_is_a_test check (not is_sample or is_test)
);
create index orders_roastery_status_idx on orders (roastery_id, status, roast_date);
create index orders_user_idx on orders (user_id, created_at desc) where user_id is not null;
create index orders_customer_idx on orders (customer_id, roastery_id, placed_at desc) where customer_id is not null;
-- Roastery: order list and statements, newest first.
create index orders_roastery_created_idx on orders (roastery_id, created_at desc);
create index orders_roast_idx on orders (roast_id) where roast_id is not null;
create index orders_hold_idx on orders (hold_until) where status = 'ready';
create index orders_replaces_idx on orders (replaces_order_id) where replaces_order_id is not null;
-- One report brings one new bag, and so does one stopped roast for each order in it.
create unique index orders_new_bag_for_report_idx on orders (replaces_report_id) where status <> 'cancelled';
-- The clock looks for these many times an hour.
create index orders_waiting_idx on orders (roast_date) where status in ('placed', 'scheduled', 'roasted');
-- Who picked a bag up, for "Two named Ana that day" (Web 14.2), and the list of a day.
create index orders_fulfilled_idx on orders (roastery_id, fulfilled_at) where fulfilled_at is not null;
create index orders_points_to_come_idx on orders (fulfilled_at)
  where status = 'fulfilled' and points_earned > 0 and points_arrived_at is null and not is_test;
create index orders_gift_idx on orders (user_id) where is_gift;
-- A bag was torn, and the shop handed out another one of the same roast. Then that roast is stopped: the first bag and the second one are
-- both from it, and each gets a new one. Both new ones hang on the order that was paid, and the index refused the second. Pressed twice
-- still makes one bag: the choice stands once for each order (`batch_stop_order`), and the order is held while we look.
create index orders_new_bag_for_stop_idx on orders (replaces_stop_id) where replaces_stop_id is not null;
-- Orders
create index orders_placed_idx on orders (placed_at) where status <> 'draft';
create index orders_test_idx on orders (created_at) where is_test;
create index orders_new_bag_idx on orders (replaces_report_id) where replaces_report_id is not null;
alter table orders enable row level security;
-- Orders: the customer who paid, and the team of the roastery that fulfils it. The team may move an order along; amounts and fees can only
-- be written by eb_system. Orders: new columns, then everything that hangs off an order follows the orders policy. The label "Test" on an
-- order, for both sides. A shop reads both on its lists. The names and the note stay with the server, which hands them out with the order.
-- That a shop hides a name is between the shop and us.
grant select (id, checkout_id, roastery_id, number, status, fulfillment, roast_date, pickup_code, ship_to, tracking_number,
  subtotal_cents, shipping_cents, tax_cents, discount_cents, total_cents, acquisition, order_seq, fee_bps, fee_cents,
  fee_snapshot, points_earned, created_at, updated_at, user_id, part, roast_id, pickup_name, ready_at, hold_until, change_until,
  fulfilled_at, arrives_from, arrives_until, points_used, points_cents, is_test, placed_at, waits_for_address, replaces_order_id,
  replaces_report_id, replaces_stop_id, new_bag_on, tax_filed_by, tax_rate_bps, label_on, leaves_on, city_rules, is_gift,
  ready_by, name_for_counter, off_shelf_at, is_sample) on orders to eb_app;
grant update (status, roast_date, tracking_number, updated_at) on orders to eb_app;
grant select, insert, update, delete on orders to eb_system;
grant select (id, checkout_id, roastery_id, number, status, fulfillment, roast_date, subtotal_cents, shipping_cents, tax_cents,
  discount_cents, total_cents, acquisition, order_seq, fee_bps, fee_cents, created_at, user_id, part, roast_id, ready_at,
  fulfilled_at, placed_at, replaces_order_id, new_bag_on, tax_filed_by, tax_rate_bps) on orders to eb_numbers;
create policy system_all on orders for all to eb_system using (true) with check (true);
-- The team sees an order from the moment it is paid, and can never turn it back into a draft.
create policy own_or_team_read on orders for select to eb_app
  using (
  user_id = (select app_user_id())
  or checkout_id = (select app_checkout_id())
  or (status <> 'draft' and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  );
create policy team_update on orders for update to eb_app
  using (status <> 'draft' and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (status <> 'draft' and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy job_read on orders for select to eb_numbers using (not is_test);

create function orders_copy_whose() returns trigger
  language plpgsql
  as $$
begin
  select c.user_id, c.customer_id into new.user_id, new.customer_id from checkout c where c.id = new.checkout_id;
  return new;
end $$;

create trigger orders_copy_whose
  before insert or update of checkout_id on orders
  for each row execute function orders_copy_whose();

-- "Ship it instead" for a bag that is on the shelf already, or that nobody came for in time. It waits for its box from then on, so it is
-- "roasted" and not "ready": nobody reads "Come by until 3:00 pm" about a bag that goes in the mail.
create function order_step_is_possible() returns trigger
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
    'shipped>roasted', 'shipped>fulfilled', 'expired>roasted',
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

create table order_item (
  id                 uuid primary key default gen_random_uuid(),
  order_id           uuid not null references orders (id) on delete cascade,
  product_variant_id uuid not null references product_variant (id),
  name_snapshot      text not null,
  unit_price_cents   integer not null check (unit_price_cents > 0),
  quantity           integer not null,
  -- What the customer was promised: the roast date of a ready bag, or null for roast-to-order (the order's own roast_date then says when it
  -- will be roasted).
  roasted_on         date,
  grind              text not null default 'whole_bean',
  -- The roast that makes this bag. An order for one trip can wait for two roasts, and then `orders.roast_id` is the later one. null: the
  -- bag was roasted before it was sold.
  roast_id           uuid references roast (id),
  size_snapshot      text not null default '',
  grams              integer check (grams > 0),
  -- What was in a set on the day it was sold: [{"product_id", "name", "grams"}]. The owner may change the set later, and the roast plan,
  -- the stickers and a stopped batch still have to know what this customer was promised. null: no set.
  made_of            jsonb check (jsonb_typeof(made_of) = 'array'),
  -- A coffee went wrong, and its customer got a new bag for it. Later the rest of the same order was late, or its roast was stopped, and
  -- the money for the whole order went back, also for the coffee whose new bag was on its way. Each bag knows now what its customer has got
  -- for it, and whoever has got something has nothing more to choose. In a new bag: the line it came for.
  instead_of_id      uuid references order_item (id),
  -- So many of these bags went back as money.
  money_back_bags    integer not null default 0,
  -- "One trip" (Web 2.8) is one order with bags from two roasts. `roasted_on` is the day that stands on the bag. This is when somebody said
  -- so: an undo takes back what the tap of the last ten minutes has said, and neither the bag from Tuesday nor "Only the Rwanda" of an hour
  -- ago (Web 7.17).
  said_roasted_at    timestamptz,
  -- "We cannot make your Rwanda", and its customer takes the money for it. The order goes on with the other bag. `quantity` is what is in
  -- the order. What it goes on without is counted here, for the receipt and for the page of the order.
  left_out_bags      integer not null default 0 check (left_out_bags >= 0),
  constraint order_item_money_once check (money_back_bags between 0 and quantity),
  constraint order_item_quantity_check check (quantity > 0 or (quantity = 0 and left_out_bags > 0))
);
create index order_item_order_idx on order_item (order_id);
create index order_item_variant_idx on order_item (product_variant_id);
create index order_item_roast_idx on order_item (roast_id) where roast_id is not null;
create index order_item_roasted_idx on order_item (roasted_on) where roasted_on is not null;
create index order_item_instead_of_idx on order_item (instead_of_id) where instead_of_id is not null;
alter table order_item enable row level security;
grant select on order_item to eb_app;
grant select, insert, update, delete on order_item to eb_system;
grant select on order_item to eb_numbers;
create policy system_all on order_item for all to eb_system using (true) with check (true);
create policy via_order on order_item for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id));
create policy job_read on order_item for select to eb_numbers using (true);

create function remember_what_is_in_a_set() returns trigger language plpgsql as $$
begin
  select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.name, 'grams', s.grams) order by s.sort_order)
  into new.made_of
  from product_variant v
  join product_set_item s on s.set_id = v.product_id
  join product p on p.id = s.product_id
  where v.id = new.product_variant_id;
  return new;
end $$;

create trigger remember_what_is_in_a_set before insert on order_item
  for each row execute function remember_what_is_in_a_set();

-- Who did what to an order, and when. Append-only. This is what we show a card network if a customer disputes a charge: handed over at
-- 10:42 by this staff member, confirmation email sent at 10:42, no reply.
create table order_event (
  id            bigint generated always as identity primary key,
  order_id      uuid not null references orders (id),
  kind          text not null check (kind in (
    'placed', 'scheduled', 'changed', 'moved', 'roasted', 'ready', 'hold_extended', 'handed_over', 'label_printed', 'label_cancelled',
    'second_box', 'shipped', 'late', 'returned', 'reshipped', 'delivered', 'expired', 'cancelled', 'refunded', 'problem_reported',
    'problem_decided', 'customer_notified', 'undone', 'shop_asked', 'shop_answered', 'batch_stopped', 'batch_choice',
    'got_it', 'new_time', 'counter')),
  occurred_at   timestamptz not null default now(),
  actor_kind    text not null check (actor_kind in ('system', 'customer', 'roastery_member')),
  actor_user_id text,
  -- handed_over only: how the pickup was confirmed.
  proof         text check (proof in ('name', 'code', 'qr', 'count')),
  note          text,
  check (kind <> 'handed_over' or proof is not null),
  -- What happened to an order stays written down, also when the customer who pressed is forgotten: then it has no id. Somebody of a shop
  -- still has to stand there: they answer for what they did.
  constraint order_event_knows_the_shop check (actor_kind <> 'roastery_member' or actor_user_id is not null)
);
create index order_event_order_idx on order_event (order_id, occurred_at);
alter table order_event enable row level security;
-- The customer and the roastery team can read an order's history (the orders policy decides which orders they can see). The team can add
-- events to their own orders, as themselves. What happened to an order stays written down. Which customer pressed the button goes with the
-- customer.
grant select on order_event to eb_app;
grant insert (order_id, kind, actor_kind, actor_user_id, proof, note) on order_event to eb_app;
grant select, insert on order_event to eb_system;
grant update (actor_user_id) on order_event to eb_system;
create policy system_all on order_event for all to eb_system using (true) with check (true);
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

-- Lets a guest open their order from the receipt link. Opening it verifies the email.
create table order_access_token (
  id          uuid primary key default gen_random_uuid(),
  checkout_id uuid not null references checkout (id) on delete cascade,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz
);
create index order_access_token_checkout_idx on order_access_token (checkout_id);
alter table order_access_token enable row level security;
grant select, insert, update, delete on order_access_token to eb_system;
create policy system_all on order_access_token for all to eb_system using (true) with check (true);

-- Something changed and the customer may choose (Web 3.15, 3.19 to 3.21, 3.37, 3.43). The kinds and what each offers are in
-- packages/core/src/orders/choices.ts.
create table order_choice (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references orders (id),
  kind           text not null check (kind in (
    'moved', 'cannot_make', 'returned', 'shop_closed', 'not_ready', 'late')),
  -- what we offered, with dates and amounts, as shown
  options        jsonb not null,
  -- why, in the shop's own words (Web 7.9, 8.19): the customer reads it
  shop_says      text check (char_length(shop_says) between 1 and 280),
  -- what happens with no answer
  default_option text not null,
  answer_by      timestamptz not null,
  chosen         text,
  chosen_at      timestamptz,
  created_at     timestamptz not null default now()
);
create unique index order_choice_open_idx on order_choice (order_id) where chosen is null;
create index order_choice_order_idx on order_choice (order_id, created_at);
alter table order_choice enable row level security;
grant select on order_choice to eb_app;
grant select, insert, update, delete on order_choice to eb_system;
create policy system_all on order_choice for all to eb_system using (true) with check (true);
create policy via_order on order_choice for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id));

-- Saying nothing is a "yes" only once (whenSilent in choices.ts). When the shop needs longer again, or the same thing goes wrong again, no
-- answer means the money back. For delays: 16 CFR 435.2(b).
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

-- One promo per order. Eligibility checks look for an earlier redemption at the same roastery by the same account, card, or shipping
-- address.
create table promo_redemption (
  id                    uuid primary key default gen_random_uuid(),
  promo_rule_id         uuid not null references promo_rule (id),
  order_id              uuid not null unique references orders (id),
  roastery_id           uuid not null references roastery (id),
  user_id               text,
  email                 citext,
  card_fingerprint      text,
  shipping_address_hash text,
  amount_cents          integer not null check (amount_cents > 0),
  created_at            timestamptz not null default now(),
  -- The $3.00 counts once for each person at each roastery: by account, email, card and address (Web 10.14). The row is written before the
  -- card is charged, so two open windows cannot both get it. An order that is cancelled or never paid gives it back, and then it can be
  -- used again.
  given_back_at         timestamptz
);
create unique index promo_redemption_user_idx on promo_redemption (roastery_id, user_id)
  where given_back_at is null;
create unique index promo_redemption_email_idx on promo_redemption (roastery_id, email)
  where given_back_at is null;
create unique index promo_redemption_card_idx on promo_redemption (roastery_id, card_fingerprint)
  where given_back_at is null;
create unique index promo_redemption_addr_idx on promo_redemption (roastery_id, shipping_address_hash)
  where given_back_at is null;
create index promo_redemption_rule_idx on promo_redemption (promo_rule_id);
create index promo_redemption_roastery_idx on promo_redemption (roastery_id);
alter table promo_redemption enable row level security;
grant select, insert, update, delete on promo_redemption to eb_system;
create policy system_all on promo_redemption for all to eb_system using (true) with check (true);

create table points_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    text not null,
  delta      integer not null check (delta <> 0),
  reason     text not null check (reason in ('earn', 'redeem', 'expire', 'adjust', 'take_back', 'give_back',
    'invite',     
    'invited')),
  order_id   uuid references orders (id),
  created_at timestamptz not null default now(),
  -- What one of us wrote beside points that were added by hand.
  note       text check (char_length(note) <= 200)
);
create index points_ledger_user_idx on points_ledger (user_id, created_at);
create index points_ledger_order_idx on points_ledger (order_id) where order_id is not null;
-- An order brings points once and takes them once. They are written ten minutes after the bag was handed over, when nobody can undo that
-- any more. A part refund can take back or give back more than once.
create unique index points_once_for_an_order_idx on points_ledger (order_id, reason)
  where reason in ('earn', 'redeem');
alter table points_ledger enable row level security;
grant select on points_ledger to eb_app;
grant select, insert on points_ledger to eb_system;
create policy system_all on points_ledger for all to eb_system using (true) with check (true);
create policy own_read on points_ledger for select to eb_app
  using (user_id = (select app_user_id()));
create trigger not_for_a_test_order before insert on points_ledger for each row execute function not_for_a_test_order();
-- Nobody spends points twice, not even in the same second. What a checkout held while the bank was asked is promised: the card has paid
-- already when these rows are written. A refund may have taken points away in that minute, and then the balance goes below zero until the
-- next ones arrive.
create function points_are_there() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare held integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('points ' || new.user_id, 0));
  select c.points_held into held
    from orders o join checkout c on c.id = o.checkout_id where o.id = new.order_id;
  if coalesce(held, 0) >= -new.delta then
    return new;
  end if;
  if (select coalesce(sum(l.delta), 0) from points_ledger l where l.user_id = new.user_id) + new.delta < 0 then
    raise exception 'Not enough points' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger points_are_there before insert on points_ledger
  for each row when (new.reason = 'redeem') execute function points_are_there();

create table invite_code (
  code       text primary key,
  user_id    text not null unique,
  created_at timestamptz not null default now(),
  constraint invite_code_person foreign key (user_id) references auth_user (id),
  -- The word of a link: eightblocks.market/hi/dana.
  constraint a_short_word check (code ~ '^[a-z][a-z0-9]{1,29}$')
);
alter table invite_code enable row level security;
grant select on invite_code to eb_app;
grant select, insert, update, delete on invite_code to eb_system;
create policy system_all on invite_code for all to eb_system using (true) with check (true);
create policy own_read on invite_code for select to eb_app using (user_id = (select app_user_id()));

create table invite_use (
  checkout_id   uuid primary key references checkout (id) on delete cascade,
  code          text references invite_code (code) on update cascade on delete set null,
  -- As the rule was on that day. The one who sent the link may have brought enough friends for this year.
  for_friend    integer not null check (for_friend > 0),
  for_sender    integer not null check (for_sender >= 0),
  made_at       timestamptz not null,
  sender_got_at timestamptz,
  -- needs an account, and it may come later than the coffee
  friend_got_at timestamptz
);
create index invite_use_code_idx on invite_use (code, made_at);
create index invite_use_open_idx on invite_use (made_at) where sender_got_at is null or friend_got_at is null;
alter table invite_use enable row level security;
grant select, insert, update, delete on invite_use to eb_system;
create policy system_all on invite_use for all to eb_system using (true) with check (true);

create table gift (
  -- Web 12.9 and 12.12, App 8.10
  order_id       uuid primary key references orders (id),
  from_name      text not null,
  to_name        text not null,
  -- may stay empty when the giver typed the address
  to_email       citext,
  -- on a card in the box, which shows no price
  message        text check (char_length(message) <= 200),
  -- 14 days after paying. After that the giver gets the money back
  give_up_at     timestamptz,
  answered_at    timestamptz,
  -- The link in the email carries our signature, the order and the number of the letter. So nothing secret has to lie here. Until when
  -- somebody can answer is the order-by time of its roast, and that one can move.
  asked_at       timestamptz,
  asks           integer not null default 0 check (asks >= 0),
  -- A roast went by without an answer, and we asked once more.
  asked_again_at timestamptz,
  -- Whose hands typed the address. One that the friend typed is never shown to the giver.
  answered_by    text check (answered_by in ('friend', 'giver')),
  bounced_at     timestamptz,
  constraint asked_is_whole check ((asked_at is null) = (give_up_at is null) and (asked_at is null or (to_email is not null and asks > 0))),
  constraint an_answer_is_somebodys check ((answered_at is null) = (answered_by is null))
);
create index gift_waits_idx on gift (give_up_at) where answered_at is null and asked_at is not null;
alter table gift enable row level security;
grant select, insert, update, delete on gift to eb_system;
create policy system_all on gift for all to eb_system using (true) with check (true);

-- The page of a friend (App C.8). Whoever has the link sees the name, the bag and the code, until it is picked up or the customer ends it.
create table friend_pickup (
  order_id   uuid primary key references orders (id) on delete cascade,
  token_hash text not null unique,
  -- null: the customer took the link along and sent it themselves.
  email      text check (char_length(email) <= 200),
  created_at timestamptz not null,
  ended_at   timestamptz
);
alter table friend_pickup enable row level security;
grant select, insert, update, delete on friend_pickup to eb_system;
create policy system_all on friend_pickup for all to eb_system using (true) with check (true);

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
alter table guest_phone enable row level security;
grant select, insert, update, delete on guest_phone to eb_system;
create policy system_all on guest_phone for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- The books
-- ---------------------------------------------------------------------------

-- A posting is positive for a debit and negative for a credit. The postings of one entry must sum to zero; the application enforces this in
-- one transaction.
create table account (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,
  name        text not null,
  kind        text not null check (kind in ('asset', 'liability', 'revenue', 'expense')),
  roastery_id uuid references roastery (id),
  created_at  timestamptz not null default now()
);
create unique index account_code_idx on account (code) where roastery_id is null;
create unique index account_roastery_code_idx on account (roastery_id, code) where roastery_id is not null;
alter table account enable row level security;
grant select, insert, update, delete on account to eb_system;
create policy system_all on account for all to eb_system using (true) with check (true);

create table payout (
  id                 uuid primary key default gen_random_uuid(),
  roastery_id        uuid not null references roastery (id),
  period_start       date not null,
  period_end         date not null,
  amount_cents       integer not null check (amount_cents >= 0),
  stripe_payout_id   text unique,
  status             text not null default 'planned' check (status in ('planned', 'sent', 'paid', 'failed')),
  failure_note       text,
  arrives_on         date,
  created_at         timestamptz not null default now(),
  -- While the shop files it, we set the tax aside and send it in one sum before it is due. It is a payout of its own, so the weekly one
  -- stays the coffee money to the cent.
  kind               text not null default 'sales' check (kind in ('sales', 'sales_tax')),
  -- One transfer for each payout. The money of an order waits on our account at Stripe until its Friday, so a refund before that needs no
  -- transfer back.
  stripe_transfer_id text unique,
  -- Whose bank it went to. A roastery can change hands, and the money earned before belongs to whoever earned it.
  stripe_account_id  text,
  sent_at            timestamptz,
  -- A payout that came back is sent again from the same row. The number makes a new key for Stripe.
  tries              integer not null default 1 check (tries between 1 and 20),
  -- A payout is one for its period and its bank. One without a bank counts as the same as another one without, or there could be two of
  -- them for the same week.
  -- It is known by its last day: April, the second quarter and a week of April can begin on the same one.
  constraint payout_once unique nulls not distinct (roastery_id, kind, period_end, stripe_account_id),
  check (period_end >= period_start)
);
alter table payout enable row level security;
grant select (id, roastery_id, period_start, period_end, amount_cents, status, failure_note, arrives_on, created_at, kind) on
  payout to eb_app;
grant select, insert, update, delete on payout to eb_system;
grant select (id, roastery_id, period_start, period_end, amount_cents, status, arrives_on, kind) on payout to eb_numbers;
create policy system_all on payout for all to eb_system using (true) with check (true);
create policy manager_read on payout for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on payout for select to eb_numbers using (true);
create policy numbers_read on payout for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));

create table journal_entry (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null,
  checkout_id uuid references checkout (id),
  order_id    uuid references orders (id),
  memo        text,
  occurred_at timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  -- Every night our books are compared with the list of the payment company, line by line (docs/JOBS_AND_MESSAGES.md, part 2). Every entry
  -- that moves money there says what it is about: a payment, our refund, our payout, a dispute.
  ref         text
);
-- Ledger: statements read entries by order and by checkout.
create index journal_entry_order_idx on journal_entry (order_id) where order_id is not null;
create index journal_entry_checkout_idx on journal_entry (checkout_id) where checkout_id is not null;
create index journal_entry_ref_idx on journal_entry (ref) where ref is not null;
-- Money
create index journal_entry_when_idx on journal_entry (occurred_at, id);
alter table journal_entry enable row level security;
-- The ledgers are append-only, for everyone. Corrections are new rows.
grant select, insert on journal_entry to eb_system;
create policy system_all on journal_entry for all to eb_system using (true) with check (true);

-- Books that do not balance cannot be written. Checked when the transaction ends, because an entry and its lines arrive one after the
-- other.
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
create trigger not_for_a_test_order before insert on journal_entry for each row execute function not_for_a_test_order();

create table posting (
  id               uuid primary key default gen_random_uuid(),
  journal_entry_id uuid not null references journal_entry (id),
  account_id       uuid not null references account (id),
  amount_cents     bigint not null check (amount_cents <> 0),
  payout_id        uuid references payout (id)
);
create index posting_account_idx on posting (account_id);
create index posting_entry_idx on posting (journal_entry_id);
create index posting_open_idx on posting (account_id) where payout_id is null;
create index posting_payout_idx on posting (payout_id) where payout_id is not null;
alter table posting enable row level security;
-- The books are written once. This mark is the only thing that is ever added to a line, and it stays.
grant select, insert on posting to eb_system;
grant update (payout_id) on posting to eb_system;
create policy system_all on posting for all to eb_system using (true) with check (true);
create policy system_pays on posting for update to eb_system using (true) with check (true);
create constraint trigger entry_sums_to_zero after insert on posting
  deferrable initially deferred for each row execute function entry_sums_to_zero();
create function a_line_is_paid_once() returns trigger language plpgsql as $$
begin
  raise exception 'This line of the books is paid already' using errcode = 'check_violation';
end $$;

create trigger a_line_is_paid_once before update of payout_id on posting
  for each row when (old.payout_id is not null and new.payout_id is distinct from old.payout_id)
  execute function a_line_is_paid_once();

create table order_transfer (
  order_id       uuid primary key references orders (id),
  roastery_id    uuid not null references roastery (id),
  payout_id      uuid references payout (id),
  amount_cents   integer not null check (amount_cents >= 0),
  card_fee_cents integer not null check (card_fee_cents >= 0),
  -- handed over, first scan, or day 7
  released_at    timestamptz,
  created_at     timestamptz not null default now()
);
create index order_transfer_payout_idx on order_transfer (payout_id);
create index order_transfer_roastery_idx on order_transfer (roastery_id);
alter table order_transfer enable row level security;
grant select (order_id, roastery_id, payout_id, amount_cents, card_fee_cents, released_at) on order_transfer to eb_app;
grant select, insert, update, delete on order_transfer to eb_system;
grant select (order_id, roastery_id, payout_id, amount_cents, card_fee_cents, released_at) on order_transfer to eb_numbers;
create policy system_all on order_transfer for all to eb_system using (true) with check (true);
create policy manager_read on order_transfer for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on order_transfer for select to eb_numbers using (true);
create policy numbers_read on order_transfer for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create trigger not_for_a_test_order before insert on order_transfer for each row execute function not_for_a_test_order();

create table stripe_day (
  -- a day of UTC, as they count
  day           date primary key,
  -- so many lines had their list
  lines         integer not null,
  -- what they took. Booked with the day
  fees_cents    integer not null,
  -- what went to our own bank
  to_bank_cents bigint not null,
  -- [{ "ref", "what", "theirs", "ours" }]
  differences   jsonb not null default '[]',
  checked_at    timestamptz not null,
  -- one of us found out why (Web 10.15)
  settled_at    timestamptz,
  settled_by    text,
  note          text
);
alter table stripe_day enable row level security;
grant select, insert, update on stripe_day to eb_system;
create policy system_all on stripe_day for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Something is wrong
-- ---------------------------------------------------------------------------

create table problem_report (
  id                      uuid primary key default gen_random_uuid(),
  order_id                uuid not null references orders (id),
  -- null for a guest who came through the receipt link
  reported_by             text,
  reason                  text not null check (reason in (
    'late', 'not_here', 'damaged_box', 'came_back_address', 'came_back_carrier',
    'shop_closed', 'not_ready', 'not_found', 'given_to_someone_else',
    'wrong_coffee', 'wrong_grind', 'missing_bag', 'too_little', 'torn_bag',
    'old_date', 'burnt_or_stale', 'bad_smell_or_mold', 'foreign_object',
    'not_my_taste', 'felt_ill', 'charged_twice', 'refund_missing', 'discount_missing')),
  bags                    integer not null default 1 check (bags > 0),
  note                    text,
  photo_keys              text[] not null default '{}',
  wants                   text not null check (wants in (
    'new_bag', 'refund', 'ship_again', 'more_days', 'answer')),
  amount_cents            integer not null check (amount_cents >= 0),
  status                  text not null default 'open' check (status in (
    'tip_given', 'waits_for_photo', 'waits_for_customer', 'waits_for_shop', 'calling',
    'open', 'approved', 'declined', 'second_look', 'closed')),
  -- 'rule' when approved by itself
  decided_by              text,
  decided_at              timestamptz,
  answer                  text,
  cost_on                 text check (cost_on in ('roastery', 'platform', 'carrier', 'customer', 'nobody')),
  roastery_disagrees_note text,
  roastery_disagreed_at   timestamptz,
  created_at              timestamptz not null default now(),
  order_item_id           uuid references order_item (id),
  -- The coffee and its roast day, copied, so "two people say the same about one roast" is one lookup.
  product_id              uuid references product (id),
  roasted_on              date,
  -- the two or three questions we asked
  answers                 jsonb not null default '{}',
  -- "Only for this call" (Web 3.31, App 5.41): whoever closes the call has to take the number out.
  call_phone              text,
  first_answer_at         timestamptz,
  -- "That is right", or "I disagree" with a photo of the pack list (Web 7.13, 7.15).
  roastery_agreed_at      timestamptz,
  roastery_photo_keys     text[] not null default '{}',
  -- "Ask us to look again" (Web 3.16). Once: the second answer is final.
  second_look_at          timestamptz,
  second_note             text check (char_length(second_note) <= 2000),
  second_photo_keys       text[] not null default '{}',
  -- Why it ended without a decision.
  closed_because          text check (closed_because in ('turned_up', 'no_answer', 'nothing_wrong', 'unfinished')),
  -- The disagreement of a shop, and how one of us settled it (Web 7.15).
  shop_settled_at         timestamptz,
  shop_was_right          boolean,
  shop_settled_text       text,
  -- Who read both sides after a shop did not agree, and what came back to it.
  shop_settled_by         text,
  shop_settled_cents      integer check (shop_settled_cents >= 0),
  check (status not in ('approved', 'declined') or decided_at is not null),
  constraint problem_report_phone_only_to_call check (call_phone is null or status = 'calling'),
  constraint problem_report_one_answer check (roastery_agreed_at is null or roastery_disagreed_at is null)
);
create index problem_report_order_idx on problem_report (order_id);
create index problem_report_open_idx on problem_report (created_at) where status in ('open', 'second_look');
create index problem_report_batch_idx on problem_report (product_id, roasted_on) where product_id is not null;
-- "Send" pressed twice is one report. When it is decided, the same bag can be reported again.
create unique index problem_report_open_once_idx on problem_report (order_id, order_item_id, reason) nulls not distinct
  where status not in ('approved', 'declined', 'closed');
create index problem_report_quiet_idx on problem_report (created_at)
  where status in ('tip_given', 'waits_for_photo', 'waits_for_customer');
-- What goes wrong
create index problem_report_item_idx on problem_report (order_item_id) where order_item_id is not null;
alter table problem_report enable row level security;
-- A report is seen by the customer and the roastery, but a taste report only by the customer: the roastery is never told who disliked its
-- coffee. decided_by stays internal.
grant select (id, order_id, reason, bags, note, photo_keys, wants, amount_cents, status, decided_at, answer, cost_on,
  roastery_disagrees_note, roastery_disagreed_at, created_at, order_item_id, product_id, roasted_on, answers, first_answer_at,
  roastery_agreed_at, roastery_photo_keys, second_look_at, second_note, second_photo_keys, closed_because, shop_settled_at,
  shop_was_right, shop_settled_text, shop_settled_cents) on problem_report to eb_app;
grant select, insert, update, delete on problem_report to eb_system;
grant select (id, order_id, reason, bags, amount_cents, status, cost_on, created_at, product_id, roasted_on) on problem_report to
  eb_numbers;
create policy system_all on problem_report for all to eb_system using (true) with check (true);
create policy customer_read on problem_report for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id
  and (o.user_id = (select app_user_id()) or o.checkout_id = (select app_checkout_id()))));
-- Who disliked a coffee, and what happened with somebody's card, is not the shop's business.
create policy team_read on problem_report for select to eb_app
  using (reason not in ('not_my_taste', 'charged_twice', 'refund_missing', 'discount_missing')
  and exists (select 1 from orders o where o.id = order_id
  and o.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));
create policy job_read on problem_report for select to eb_numbers using (true);
create trigger not_for_a_test_order before insert on problem_report for each row execute function not_for_a_test_order();
alter table orders add constraint orders_replaces_report_id_fkey foreign key (replaces_report_id) references problem_report (id);

create table refund (
  id                  uuid primary key default gen_random_uuid(),
  order_id            uuid not null references orders (id),
  problem_report_id   uuid references problem_report (id),
  amount_cents        integer not null check (amount_cents > 0),
  reason              text not null check (reason in (
    'cancelled', 'cannot_make', 'moved', 'problem', 'taste', 'not_arrived', 'goodwill',
    'batch_stopped', 'charged_twice', 'discount', 'became_pickup', 'gift_unanswered', 'dispute')),
  stripe_refund_id    text unique,
  -- waiting: decided, and Stripe has not confirmed it yet. It counts as money that went back, so a second refund cannot use it, and the
  -- customer reads "We are sending it" (FLOWS.md, part 6). by_their_bank: they went there, and we lost. We have sent nothing, and the order, the shop's
  -- numbers and the state's form know it all the same.
  status              text not null default 'waiting' check (status in ('waiting', 'sent', 'arrived', 'failed', 'by_their_bank')),
  -- the day we tell the customer
  statement_by        date not null,
  created_by          text not null,
  created_at          timestamptz not null default now(),
  -- What a refund is made of. The shop's numbers and the state's form take off the coffee, not what the customer got, and only when the
  -- shop is the one who gave it back. true: the sale was undone. The shop gives its price back (its mistake), or never got it (cancelled).
  -- false: we paid the customer, or the mail will, and the shop keeps its money.
  undoes_sale         boolean not null,
  -- at list price
  coffee_cents        integer not null check (coffee_cents >= 0),
  -- our $3.00 and points in it: back to us
  ours_cents          integer not null default 0 check (ours_cents >= 0),
  tax_cents           integer not null default 0 check (tax_cents >= 0),
  shipping_cents      integer not null default 0 check (shipping_cents >= 0),
  -- So much of the postage has bought a label already, and the shop was at fault: it comes off its payout, and so off its numbers.
  postage_on_shop_cents integer not null default 0 check (postage_on_shop_cents between 0 and shipping_cents),
  -- Null: from the first payment. Else from the postage that was paid later.
  postage_payment_id  uuid,
  -- The shop's mistake costs it what it got for the bag, not the price on the shelf. Our commission comes back to it, and we carry the card
  -- fee, which Stripe keeps: 22.00 - 4.40 - 0.65 = 16.95 (feesBackFor).
  fee_back_cents      integer not null default 0 check (fee_back_cents >= 0),
  card_fee_back_cents integer not null default 0 check (card_fee_back_cents >= 0),
  -- 2: more money after "Ask us to look again" (Web 3.16).
  look                smallint not null default 1 check (look in (0, 1, 2)),
  -- A refund whose card is closed comes back to us (docs/FLOWS.md, "When a refund does not arrive"). The customer still has a right to it,
  -- so one of us pays it another way and writes down how. Until then it stands at the top of our page (10.1), and in the books on
  -- `owed_to_customers`.
  came_back_at        timestamptz,
  other_way_at        timestamptz,
  other_way_by        text,
  other_way_how       text check (length(other_way_how) between 3 and 200),
  -- A new order in place of a bad one can hold two coffees. If the shop cannot make first the one and then the other, money goes back
  -- twice, and both times it belongs to the report that brought them. The index for "one report gives money once" refused the second, so
  -- the customer waited for nothing. `new_bag_id`: whose bags this money is for. Without it, taking the rest of such an order back also
  -- gave back a bag of the first order that was fine. `look` 0: nobody decided anything about the report, its new bag did not come.
  new_bag_id          uuid references orders (id),
  constraint refund_adds_up check (amount_cents = coffee_cents - ours_cents + tax_cents + shipping_cents),
  constraint refund_of_postage_only check (postage_payment_id is null or (coffee_cents = 0 and ours_cents = 0 and tax_cents = 0)),
  constraint refund_fees_back check (fee_back_cents + card_fee_back_cents <= coffee_cents
    and (undoes_sale or fee_back_cents + card_fee_back_cents + postage_on_shop_cents = 0)),
  constraint refund_came_back check ((status = 'failed') = (came_back_at is not null)),
  constraint refund_other_way check ((other_way_at is null and other_way_by is null and other_way_how is null)
    or (status = 'failed' and other_way_at is not null and other_way_by is not null and other_way_how is not null))
);
create index refund_order_idx on refund (order_id);
create index refund_waiting_idx on refund (created_at) where status in ('waiting', 'sent');
-- It waits for one of us.
create index refund_came_back_idx on refund (came_back_at) where status = 'failed' and other_way_at is null;
create index refund_new_bag_idx on refund (new_bag_id) where new_bag_id is not null;
-- One report is paid once, also when a rule and one of us decide it in the same second.
create unique index refund_once_for_a_report_idx on refund (problem_report_id, look, postage_payment_id)
  nulls not distinct where problem_report_id is not null and status <> 'failed' and look > 0;
create index refund_report_idx on refund (problem_report_id) where problem_report_id is not null;
create index refund_postage_idx on refund (postage_payment_id) where postage_payment_id is not null;
alter table refund enable row level security;
-- Refunds are the customer's business. The roastery sees the effect in its statement. The customer reads it at the order.
grant select (id, order_id, amount_cents, reason, status, statement_by, created_at, came_back_at, other_way_at, other_way_how) on
  refund to eb_app;
grant select, insert, update, delete on refund to eb_system;
grant select (id, order_id, amount_cents, reason, status, created_at, undoes_sale, coffee_cents, tax_cents, fee_back_cents,
  card_fee_back_cents) on refund to eb_numbers;
create policy system_all on refund for all to eb_system using (true) with check (true);
create policy customer_read on refund for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id
  and (o.user_id = (select app_user_id()) or o.checkout_id = (select app_checkout_id()))));
create policy job_read on refund for select to eb_numbers using (true);
create trigger not_for_a_test_order before insert on refund for each row execute function not_for_a_test_order();
-- What counts as given back: also a refund that came back, because we owe it another way. "Charged twice" is no way around this: a payment
-- here has one charge, so it means that somebody bought twice, and the order that is one too many ends with all its money back, like any
-- other.
create function refund_within_payment() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  paid record;
  back record;
begin
  -- The lock lets a second refund of this order wait until the first one is written.
  select o.subtotal_cents as coffee, o.discount_cents + o.points_cents as ours, o.tax_cents as tax,
         o.shipping_cents as shipping
    into paid from orders o where o.id = new.order_id for no key update;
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
    where f.order_id = new.order_id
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

create table batch_stop (
  -- Web 14.3, 14.4, 10.25
  id                uuid primary key default gen_random_uuid(),
  roastery_id       uuid not null references roastery (id),
  product_id        uuid not null references product (id),
  roasted_on        date not null,
  -- empty: every batch of that day
  batch_numbers     smallint[] not null default '{}',
  -- quality: it does not taste right. safety: nobody should drink it, and a phone rings.
  kind              text not null check (kind in ('quality', 'safety')),
  stopped_by        text not null check (stopped_by in ('roastery', 'us', 'rule')),
  actor             text,
  message           text not null check (char_length(message) between 1 and 1000),
  stopped_at        timestamptz not null default now(),
  told_at           timestamptz,
  -- after this day whoever said nothing gets a refund
  choose_by         date,
  authority_told_at timestamptz,
  reopened_at       timestamptz,
  closed_by         text,
  -- A stopped roast is over when somebody knows why it happened.
  closed_at         timestamptz,
  cause             text check (char_length(cause) between 1 and 500)
);
-- Pressed twice is stopped once, so nobody gets two emails. A safety stop can still follow a quality stop.
create unique index batch_stop_running_idx on batch_stop (product_id, roasted_on, kind, batch_numbers)
  where reopened_at is null;
create index batch_stop_day_idx on batch_stop (roasted_on);
create index batch_stop_product_idx on batch_stop (product_id, roasted_on);
create index batch_stop_roastery_idx on batch_stop (roastery_id, stopped_at);
alter table batch_stop enable row level security;
grant select (id, roastery_id, product_id, roasted_on, batch_numbers, kind, stopped_by, message, stopped_at, told_at, choose_by,
  reopened_at) on batch_stop to eb_app;
grant select, insert, update, delete on batch_stop to eb_system;
create policy system_all on batch_stop for all to eb_system using (true) with check (true);
create policy team_read on batch_stop for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

-- A set holds several coffees. Whoever finds mold in one cannot say which of them it was, and a stop of the set would leave the single bags
-- of the same roast on sale, and nobody who has one would hear of it. So each coffee in it is stopped by itself (`stopBag`).
create function a_set_is_no_roast() returns trigger language plpgsql as $$
begin
  if exists (select 1 from product p where p.id = new.product_id and p.kind = 'set') then
    raise exception 'a set is no roast: each coffee in it is stopped' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger a_set_is_no_roast before insert or update of product_id on batch_stop
  for each row execute function a_set_is_no_roast();
alter table orders add constraint orders_replaces_stop_id_fkey foreign key (replaces_stop_id) references batch_stop (id);

create table batch_stop_order (
  batch_stop_id uuid not null references batch_stop (id) on delete cascade,
  order_id      uuid not null references orders (id),
  bags          integer not null check (bags > 0),
  read_at       timestamptz,
  -- 'settled': they had their money or a new bag before. 'other_roast': their bag was moved to another roast, or nobody can make it now.
  choice        text check (choice in ('new_bag', 'refund', 'settled', 'other_roast')),
  chosen_by     text check (chosen_by in ('customer', 'time')),
  chosen_at     timestamptz,
  -- A tablet without a signal did not know of the stop, and gave the bag away after it. So it is with them, and did not stay in the shop.
  left_all_the_same boolean not null default false,
  primary key (batch_stop_id, order_id),
  check ((choice is null) = (chosen_at is null))
);
create index batch_stop_order_order_idx on batch_stop_order (order_id);
alter table batch_stop_order enable row level security;
grant select on batch_stop_order to eb_app;
grant select, insert, update, delete on batch_stop_order to eb_system;
create policy system_all on batch_stop_order for all to eb_system using (true) with check (true);
create policy via_order on batch_stop_order for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id));
-- If nobody should drink it, everybody may know. If it only came out too dark, the people who bought it know, and nobody is punished in
-- public for being honest.
create policy bought_or_unsafe on batch_stop for select to eb_app
  using (told_at is not null
  and (kind = 'safety' or exists (select 1 from batch_stop_order b where b.batch_stop_id = batch_stop.id)));

-- "Still to do" on 14.4. The team ticks it off, with who and when. The last one holds what happened.
create table batch_stop_step (
  batch_stop_id uuid not null references batch_stop (id) on delete cascade,
  roastery_id   uuid not null references roastery (id),
  step          text not null check (step in ('shelf', 'cafes', 'own_website', 'counter_sign', 'written_down')),
  note          text check (char_length(note) <= 2000),
  done_by       text not null,
  done_at       timestamptz not null default now(),
  primary key (batch_stop_id, step),
  check (step <> 'written_down' or note is not null)
);
create index batch_stop_step_roastery_idx on batch_stop_step (roastery_id);
alter table batch_stop_step enable row level security;
-- What the shop still has to do after a stop. Whoever did it ticks it, in their own name.
grant select, insert, update, delete on batch_stop_step to eb_app;
grant select, insert, update, delete on batch_stop_step to eb_system;
create policy system_all on batch_stop_step for all to eb_system using (true) with check (true);
create policy team_read on batch_stop_step for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy team_tick on batch_stop_step for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (done_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create trigger same_roastery before insert or update on batch_stop_step
  for each row execute function same_roastery('batch_stop_id:batch_stop');

create table bank_dispute (
  id                uuid primary key default gen_random_uuid(),
  checkout_id       uuid not null references checkout (id),
  order_id          uuid references orders (id),
  -- Null: the first payment, with all its orders. Else the postage that was paid later, and the coffee has nothing to do with it.
  postage_payment_id uuid,
  stripe_dispute_id text not null unique,
  amount_cents      integer not null check (amount_cents > 0),
  reason            text not null,
  respond_by        timestamptz,
  status            text not null default 'open' check (status in ('open', 'sent', 'won', 'lost', 'accepted')),
  evidence          jsonb not null default '{}',
  created_at        timestamptz not null default now(),
  -- what they took so far, with their fee. Below zero
  moved_cents       integer not null default 0,
  answered_at       timestamptz,
  answered_by       text,
  closed_at         timestamptz,
  cost_on           text check (cost_on in ('roastery', 'platform'))
);
create index bank_dispute_open_idx on bank_dispute (respond_by) where status = 'open';
create index bank_dispute_checkout_idx on bank_dispute (checkout_id);
create index bank_dispute_order_idx on bank_dispute (order_id) where order_id is not null;
alter table bank_dispute enable row level security;
grant select, insert, update, delete on bank_dispute to eb_system;
create policy system_all on bank_dispute for all to eb_system using (true) with check (true);

create table concern_report (
  -- about a roastery, not an order (Web 11.8)
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id),
  kind        text not null check (kind in ('food_safety', 'false_date', 'identity', 'other')),
  body        text not null,
  email       citext,
  -- The law wants a phone number next to the page (15 U.S.C. 45f). One of us types in what a caller says.
  came_by     text not null default 'page' check (came_by in ('page', 'phone')),
  handled_at  timestamptz,
  created_at  timestamptz not null default now(),
  -- A concern and a report about a page end with a word of ours.
  handled_by  text,
  outcome     text check (char_length(outcome) <= 500),
  answer      text check (char_length(answer) <= 4000)
);
create index concern_report_roastery_idx on concern_report (roastery_id);
alter table concern_report enable row level security;
grant insert (roastery_id, kind, body, email) on concern_report to eb_app;
grant select, insert, update, delete on concern_report to eb_system;
create policy system_all on concern_report for all to eb_system using (true) with check (true);
create policy anyone_insert on concern_report for insert to eb_app
  with check (exists (select 1 from roastery r where r.id = roastery_id));

-- "Is this bag on your shelf?" (Web 14.2, 5.57). No answer in time means the customer is right.
create table shop_question (
  id                uuid primary key default gen_random_uuid(),
  problem_report_id uuid not null unique references problem_report (id),
  roastery_id       uuid not null references roastery (id),
  asked_at          timestamptz not null default now(),
  answer_by         timestamptz not null,
  answer            text check (answer in ('mixed_up', 'still_here', 'was_here', 'no_answer')),
  note              text check (char_length(note) <= 1000),
  -- null when the time ran out
  answered_by       text,
  answered_at       timestamptz,
  check ((answer is null) = (answered_at is null))
);
create index shop_question_open_idx on shop_question (answer_by) where answer is null;
create index shop_question_roastery_idx on shop_question (roastery_id, asked_at);
alter table shop_question enable row level security;
grant select on shop_question to eb_app;
grant select, insert, update, delete on shop_question to eb_system;
create policy system_all on shop_question for all to eb_system using (true) with check (true);
create policy team_read on shop_question for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

create table support_thread (
  -- Web 10.21, App 8.38
  id                uuid primary key default gen_random_uuid(),
  user_id           text,
  email             citext,
  order_id          uuid references orders (id),
  roastery_id       uuid references roastery (id),
  about             text not null,
  status            text not null default 'open' check (status in ('open', 'answered', 'closed')),
  created_at        timestamptz not null default now(),
  -- Talking with us (Web 3.35). A guest reads the conversation of the payment their link opens, and the team reads the lines about its own
  -- orders.
  problem_report_id uuid references problem_report (id),
  solved_at         timestamptz,
  was_all_right     boolean,
  last_line_at      timestamptz not null default now(),
  constraint support_thread_person foreign key (user_id) references auth_user (id),
  -- A conversation about an order belongs to whoever has the order, and follows the payment when that changes hands
  -- (`checkout_propagate_whose`). An order without an address ("Not my order") has one all the same.
  constraint support_thread_is_somebodys check (user_id is not null or email is not null or order_id is not null)
);
create index support_thread_open_idx on support_thread (created_at) where status = 'open';
create index support_thread_user_idx on support_thread (user_id) where user_id is not null;
create unique index support_thread_report_idx on support_thread (problem_report_id) where problem_report_id is not null;
create index support_thread_order_idx on support_thread (order_id) where order_id is not null;
create index support_thread_roastery_idx on support_thread (roastery_id) where roastery_id is not null;
alter table support_thread enable row level security;
-- Conversations with us: only the person who wrote. Writing goes through the server.
grant select (id, order_id, roastery_id, about, status, created_at, problem_report_id, solved_at, was_all_right, last_line_at) on
  support_thread to eb_app;
grant select, insert, update, delete on support_thread to eb_system;
create policy system_all on support_thread for all to eb_system using (true) with check (true);
create policy own_read on support_thread for select to eb_app using (user_id = (select app_user_id()));
create policy team_read on support_thread for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
-- Whoever holds the key to a payment reads what was written about it, as they read the order itself.
create policy guest_read on support_thread for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id and o.checkout_id = (select app_checkout_id())));

create table support_message (
  id         bigint generated always as identity primary key,
  thread_id  uuid not null references support_thread (id) on delete cascade,
  author     text not null check (author in ('customer', 'us', 'roastery')),
  author_id  text,
  body       text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index support_message_thread_idx on support_message (thread_id, id);
alter table support_message enable row level security;
grant select (id, thread_id, author, body, created_at) on support_message to eb_app;
grant select, insert on support_message to eb_system;
create policy system_all on support_message for all to eb_system using (true) with check (true);
create policy via_thread on support_message for select to eb_app
  using (exists (select 1 from support_thread t where t.id = thread_id));

create table saved_answer (
  -- Web 10.26
  id         uuid primary key default gen_random_uuid(),
  about      text not null unique,
  body       text not null,
  times_used integer not null default 0,
  updated_at timestamptz not null default now()
);
alter table saved_answer enable row level security;
grant select, insert, update, delete on saved_answer to eb_system;
create policy system_all on saved_answer for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Boxes and labels
-- ---------------------------------------------------------------------------

-- Since July 12, 2026 the mail takes no commercial label without length, width and height, and a wrong size will cost $3.00 a box
-- (https://www.govinfo.gov/content/pkg/FR-2026-03-31/html/2026-06223.htm). A shop measures its boxes once (Web 7.12), and each label says
-- what it was bought for.
create table shop_box (
  roastery_id uuid not null references roastery (id) on delete cascade,
  -- the box for so much coffee (USUAL_BOXES in core)
  up_to_grams integer not null check (up_to_grams > 0),
  length_in   numeric(4,1) not null,
  width_in    numeric(4,1) not null,
  height_in   numeric(4,1) not null,
  typed_by    text references auth_user (id) on delete set null,
  typed_at    timestamptz not null,
  primary key (roastery_id, up_to_grams),
  constraint shop_box_longest_first check (length_in >= width_in and width_in >= height_in and height_in > 0)
);
create index shop_box_user_idx on shop_box (typed_by) where typed_by is not null;
alter table shop_box enable row level security;
-- A price for a box is asked in the name of whoever buys.
grant select on shop_box to eb_app;
grant select, insert, update, delete on shop_box to eb_system;
create policy system_all on shop_box for all to eb_system using (true) with check (true);
create policy public_read on shop_box for select to eb_app using (exists (select 1 from roastery r where r.id = roastery_id));

-- What a box costs and how long it takes, before anybody has typed an address (Web 1.11, 1.13). Once a week a job asks the label service
-- for each shop, to the middle of its market, one row for each weight. With an address the exact price is asked (Web 2.3). Days are days on
-- which mail is delivered.
create table shipping_estimate (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  up_to_grams  integer not null check (up_to_grams > 0),
  price_cents  integer not null check (price_cents > 0),
  days_min     smallint not null check (days_min between 1 and 20),
  days_max     smallint not null check (days_max <= 20),
  looked_up_on date not null,
  primary key (roastery_id, up_to_grams),
  check (days_max >= days_min)
);
alter table shipping_estimate enable row level security;
grant select on shipping_estimate to eb_app;
grant select, insert, update, delete on shipping_estimate to eb_system;
create policy public_read on shipping_estimate for select to eb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy system_all on shipping_estimate for all to eb_system using (true) with check (true);

create table carrier_holiday (
  -- no mail on these days. Next year's list is typed in December
  carrier text not null default 'usps',
  on_date date not null,
  name    text not null,
  primary key (carrier, on_date)
);
alter table carrier_holiday enable row level security;
grant select on carrier_holiday to eb_app;
grant select, insert, update, delete on carrier_holiday to eb_system;
grant select on carrier_holiday to eb_numbers;
create policy public_read on carrier_holiday for select to eb_app using (true);
create policy system_all on carrier_holiday for all to eb_system using (true) with check (true);
create policy job_read on carrier_holiday for select to eb_numbers using (true);

create table shipment (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references orders (id),
  carrier         text not null default 'usps',
  service         text not null,
  -- the label service's id. Empty until it has answered
  label_ref       text unique,
  tracking_number text,
  -- boxOf(), or what the shop typed because its box is heavier (Web 7.12)
  grams           integer check (grams > 0),
  postage_cents   integer not null check (postage_cents >= 0),
  postage_paid_by text not null check (postage_paid_by in ('customer', 'roastery', 'platform')),
  -- buying: the row is there before we ask for the label. So two taps cannot buy two, and when the label service is silent we know what to
  -- ask for again.
  status          text not null default 'buying' check (status in (
    'buying', 'label', 'in_transit', 'late', 'delivered', 'returning', 'returned', 'cancelled')),
  expected_on     date,
  -- releases the money to the roastery
  first_scan_at   timestamptz,
  delivered_at    timestamptz,
  return_reason   text,
  created_at      timestamptz not null default now(),
  -- What happens to an order after it is paid (docs/FLOWS.md), and what the pages of it need. a page to print
  label_url       text,
  -- what the mail said last, for the customer's page
  last_news       text,
  last_news_at    timestamptz,
  -- The box came back, and it was decided how it goes on. From here on it does not "come back" any more.
  settled_at      timestamptz,
  length_in       numeric(4,1),
  width_in        numeric(4,1),
  height_in       numeric(4,1),
  heard_at        timestamptz,
  -- A label was called off, another box of the same order went out, and then the mail sees the first label, too. Nothing comes back for it,
  -- so its price stands in the books again. The order follows the other box.
  used_anyway_at  timestamptz,
  -- label_ref is now there before the label is bought: the label service has the box, and nothing is paid yet. Asked again after a silence
  -- it looks at this one first, so nobody buys two. A label is there when it has a tracking number.
  constraint shipment_has_its_label check (status in ('buying', 'cancelled') or (label_ref is not null and tracking_number is not null)),
  constraint only_a_label_that_was_called_off check (used_anyway_at is null or status = 'cancelled')
);
create index shipment_order_idx on shipment (order_id);
-- "Print label" pressed twice buys one label. The next one needs the first to be cancelled, or back.
create unique index shipment_one_label_idx on shipment (order_id) where status not in ('returned', 'cancelled');
create index shipment_moving_idx on shipment (expected_on) where status in ('in_transit', 'late');
create index shipment_tracking_idx on shipment (tracking_number) where tracking_number is not null;
alter table shipment enable row level security;
grant select (id, order_id, carrier, service, tracking_number, grams, postage_cents, postage_paid_by, status, expected_on,
  first_scan_at, delivered_at, return_reason, created_at, last_news, last_news_at, settled_at) on shipment to eb_app;
grant select, insert, update, delete on shipment to eb_system;
grant select (id, order_id, postage_cents, postage_paid_by, status, created_at) on shipment to eb_numbers;
create policy system_all on shipment for all to eb_system using (true) with check (true);
create policy via_order on shipment for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id));
create policy job_read on shipment for select to eb_numbers using (true);

create function only_a_test_label() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  if new.label_ref is not null and new.label_ref not like 'test\_%' and (select o.is_test from orders o where o.id = new.order_id) then
    raise exception 'A test order has only a test label' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger shipment_only_test_label before insert or update on shipment
  for each row execute function only_a_test_label();

-- The customer pays once more: a pickup becomes a parcel, or a box that came back goes out again (Web 3.18, 3.20, 3.39). A payment of its
-- own at Stripe, with its own refund. orders.shipping_cents stays what it was in the first payment.
create table postage_payment (
  id                       uuid primary key default gen_random_uuid(),
  order_id                 uuid not null references orders (id),
  because                  text not null check (because in ('changed', 'ship_instead', 'send_again')),
  ship_to                  jsonb not null,
  amount_cents             integer not null check (amount_cents > 0),
  stripe_payment_intent_id text unique,
  status                   text not null default 'open' check (status in ('open', 'paid', 'failed')),
  created_at               timestamptz not null default now(),
  paid_at                  timestamptz,
  check ((status = 'paid') = (paid_at is not null))
);
create index postage_payment_order_idx on postage_payment (order_id);
-- Two open windows must not pay twice: one open payment for each order, and a pickup becomes a parcel once.
create unique index postage_payment_open_idx on postage_payment (order_id) where status = 'open';
alter table postage_payment enable row level security;
-- What the customer paid later is between the customer and us. The team sees the label, not the payment.
grant select (id, order_id, because, ship_to, amount_cents, status, created_at, paid_at) on postage_payment to eb_app;
grant select, insert, update, delete on postage_payment to eb_system;
create policy system_all on postage_payment for all to eb_system using (true) with check (true);
create policy customer_read on postage_payment for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id
  and (o.user_id = (select app_user_id()) or o.checkout_id = (select app_checkout_id()))));
create trigger not_for_a_test_order before insert on postage_payment for each row execute function not_for_a_test_order();
alter table refund add constraint refund_postage_payment_id_fkey foreign key (postage_payment_id) references postage_payment (id);
alter table bank_dispute add constraint bank_dispute_postage_payment_id_fkey foreign key (postage_payment_id) references postage_payment (id);
create index bank_dispute_postage_idx on bank_dispute (postage_payment_id) where postage_payment_id is not null;

-- The mail weighs and measures boxes, and takes the difference to what the label said from our balance at the label service
-- (https://support.easypost.com/hc/en-us/articles/360054382851-USPS-Automated-Package-Verification-APV). We carry it. A shop whose boxes
-- are often heavier or bigger than their labels gets a word from us.
create table postage_correction (
  -- the label service's own. News about the same one change the amount
  id           text primary key,
  shipment_id  uuid not null references shipment (id) on delete cascade,
  roastery_id  uuid not null references roastery (id) on delete cascade,
  -- what it costs more. Below zero: less
  amount_cents integer not null,
  -- the word of the mail: 'Weight'
  because      text not null,
  -- what the mail found
  grams        integer check (grams > 0),
  length_in    numeric(4,1),
  width_in     numeric(4,1),
  height_in    numeric(4,1),
  created_at   timestamptz not null
);
create index postage_correction_shop_idx on postage_correction (roastery_id, created_at);
create index postage_correction_shipment_idx on postage_correction (shipment_id);
alter table postage_correction enable row level security;
grant select, insert, update, delete on postage_correction to eb_system;
create policy system_all on postage_correction for all to eb_system using (true) with check (true);

create table carrier_pickup (
  -- "Ask USPS to collect them", Web 7.12, 7.19
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id),
  carrier      text not null default 'usps',
  on_date      date not null,
  boxes        integer not null check (boxes > 0),
  -- the carrier's number. Empty: asked, no answer yet
  confirmation text,
  asked_by     text not null,
  cancelled_at timestamptz,
  created_at   timestamptz not null default now()
);
-- One visit a day. More boxes change the number, not the visits.
create unique index carrier_pickup_day_idx on carrier_pickup (roastery_id, carrier, on_date) where cancelled_at is null;
create index carrier_pickup_roastery_idx on carrier_pickup (roastery_id);
alter table carrier_pickup enable row level security;
-- The request to the mail carrier goes through our server. The team sees it.
grant select on carrier_pickup to eb_app;
grant select, insert, update, delete on carrier_pickup to eb_system;
create policy system_all on carrier_pickup for all to eb_system using (true) with check (true);
create policy team_read on carrier_pickup for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

create table carrier_claim (
  -- Web 10.27. The customer never waits for this.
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
  -- Who sent a claim to the mail, and who closed a stopped batch.
  sent_by       text,
  check (send_until >= can_send_from)
);
create index carrier_claim_open_idx on carrier_claim (send_until) where sent_at is null;
alter table carrier_claim enable row level security;
grant select, insert, update, delete on carrier_claim to eb_system;
create policy system_all on carrier_claim for all to eb_system using (true) with check (true);

-- One tick for each bag. Two people pack with two devices, and both see the same ticks. `bag`: the second one of "2 × Marcala".
create table packed_bag (
  order_item_id uuid not null references order_item (id) on delete cascade,
  bag           smallint not null default 1 check (bag > 0),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  packed_at     timestamptz not null,
  packed_by     text not null,
  primary key (order_item_id, bag)
);
create index packed_bag_shop_idx on packed_bag (roastery_id, packed_at);
alter table packed_bag enable row level security;
grant select, insert, update, delete on packed_bag to eb_app;
grant select, insert, update, delete on packed_bag to eb_system;
create policy system_all on packed_bag for all to eb_system using (true) with check (true);
create policy team_all on packed_bag for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

-- ---------------------------------------------------------------------------
-- Regular orders
-- ---------------------------------------------------------------------------

create table subscription (
  -- App group 7, Web 12.6 and 12.7
  id                 uuid primary key default gen_random_uuid(),
  user_id            text not null,
  roastery_id        uuid not null references roastery (id),
  product_variant_id uuid not null references product_variant (id),
  quantity           integer not null check (quantity between 1 and 20),
  grind              text not null default 'whole_bean',
  every_weeks        integer not null check (every_weeks in (1, 2, 4)),
  fulfillment        text not null check (fulfillment in ('pickup', 'shipping')),
  address_id         uuid references saved_address (id),
  payment_method_ref text not null,
  status             text not null default 'active' check (status in ('active', 'paused', 'stopped')),
  paused_until       date,
  -- price, rhythm, how to stop, exactly as shown
  agreed_terms       jsonb not null,
  agreed_at          timestamptz not null default now(),
  stopped_at         timestamptz,
  -- "Send it regularly" is an ordinary checkout. When it is paid, the regular order begins. From then on each turn has a checkout of its
  -- own, made the day before orders close. What they say at the counter, or what stands on the box.
  name               text not null check (char_length(name) between 1 and 100),
  -- The card, as its owner knows it. The card itself lies with the payment company (`payment_method_ref`).
  card_brand         text not null,
  card_last4         text not null check (card_last4 ~ '^[0-9]{4}$'),
  -- A day of its rhythm. Every other one is so many weeks before or after it.
  anchor_on          date not null,
  -- What they said yes to. A higher price counts from the turn after the one in which we said it.
  unit_cents         integer not null check (unit_cents > 0),
  shipping_cents     integer not null default 0 check (shipping_cents >= 0),
  -- A higher one that we have said, and the day of the rhythm after which it counts.
  next_unit_cents    integer check (next_unit_cents > 0),
  next_shipping_cents integer check (next_shipping_cents >= 0),
  next_after         date,
  constraint subscription_next_price check (num_nulls(next_unit_cents, next_shipping_cents, next_after) in (0, 3)),
  -- way, grind, address: what they had chosen is not possible anymore
  paused_because     text check (paused_because in ('customer', 'card', 'coffee_gone', 'way', 'grind', 'address')),
  stopped_because    text check (stopped_because in ('customer', 'us', 'shop_left', 'coffee_gone')),
  constraint subscription_person foreign key (user_id) references auth_user (id),
  check (fulfillment <> 'shipping' or address_id is not null),
  constraint paused_says_why check ((status = 'paused') = (paused_because is not null)),
  constraint only_a_pause_has_a_day check (paused_until is null or status = 'paused'),
  constraint stopped_says_why check ((status = 'stopped') = (stopped_because is not null and stopped_at is not null))
);
create index subscription_user_idx on subscription (user_id);
-- "Start" pressed twice starts one regular order. Two bags each time are a quantity of 2.
create unique index subscription_once_idx
  on subscription (user_id, product_variant_id, grind, fulfillment, address_id) nulls not distinct
  where status <> 'stopped';
create index subscription_address_idx on subscription (address_id) where address_id is not null;
create index subscription_variant_idx on subscription (product_variant_id);
create index subscription_roastery_idx on subscription (roastery_id);
alter table subscription enable row level security;
-- Reading only. Starting, changing and stopping goes through the server, because it touches money. The person sees their own ones, without
-- the number of the card at the payment company.
grant select (id, user_id, roastery_id, product_variant_id, quantity, grind, every_weeks, fulfillment, address_id, status,
  paused_until, agreed_terms, agreed_at, stopped_at, name, card_brand, card_last4, anchor_on, unit_cents, shipping_cents,
  paused_because, stopped_because, next_unit_cents, next_shipping_cents, next_after) on subscription to eb_app;
grant select, insert, update, delete on subscription to eb_system;
create policy system_all on subscription for all to eb_system using (true) with check (true);
create policy own_read on subscription for select to eb_app using (user_id = (select app_user_id()));

create table subscription_turn (
  -- one planned delivery
  id              uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references subscription (id) on delete cascade,
  roast_on        date,
  charge_at       timestamptz,
  status          text not null default 'planned' check (status in (
    'planned',      
    'set_aside',    
    'card_failed',  
    'charged',      
    'skipped')),
  -- the 12-hour message
  told_at         timestamptz,
  order_id        uuid references orders (id),
  -- The day of the rhythm. The roast may be on another day: shops move them, and take days off.
  planned_on      date not null,
  roast_id        uuid references roast (id) on delete set null,
  -- Eight in the morning of the day before orders close: then we say what will be charged, and ask the bank to set it aside.
  tell_at         timestamptz,
  checkout_id     uuid unique references checkout (id) on delete set null,
  -- Each time the bank is asked anew: another card, another coffee, another price.
  round           integer not null default 0,
  because         text check (because in (
    'customer', 'card', 'sold_out', 'no_roast', 'roast_full', 'shop_away', 'too_late', 'paused', 'stopped')),
  constraint a_turn_is_one_day unique (subscription_id, planned_on),
  constraint skipped_says_why check ((status = 'skipped') = (because is not null)),
  constraint charged_is_an_order check (status <> 'charged' or order_id is not null),
  constraint told_has_a_time check (status not in ('set_aside', 'card_failed') or (told_at is not null and charge_at is not null))
);
-- One turn at a time waits for its day.
create unique index subscription_turn_open_idx on subscription_turn (subscription_id)
  where status in ('planned', 'set_aside', 'card_failed');
create unique index subscription_turn_order_idx on subscription_turn (order_id) where order_id is not null;
create index subscription_turn_due_idx on subscription_turn (coalesce(charge_at, tell_at))
  where status in ('planned', 'set_aside', 'card_failed');
create index subscription_turn_roast_idx on subscription_turn (roast_id) where roast_id is not null;
alter table subscription_turn enable row level security;
grant select on subscription_turn to eb_app;
grant select, insert, update, delete on subscription_turn to eb_system;
create policy system_all on subscription_turn for all to eb_system using (true) with check (true);
create policy via_subscription on subscription_turn for select to eb_app
  using (exists (select 1 from subscription s where s.id = subscription_id));

-- ---------------------------------------------------------------------------
-- The bags at home, and how they tasted
-- ---------------------------------------------------------------------------

create table taste_profile (
  -- App 1.8 to 1.11, 8.8
  user_id        text primary key,
  flavor_family  text check (flavor_family in ('fruity_bright', 'chocolate_nutty', 'bold_dark')),
  brew_method    text check (brew_method in ('pour_over', 'espresso', 'french_press', 'cold_brew')),
  -- their answer (App 1.10). What App 8.8 shows is daysPerBag()
  bag_lasts_days integer check (bag_lasts_days between 1 and 120),
  updated_at     timestamptz not null default now(),
  constraint taste_profile_person foreign key (user_id) references auth_user (id)
);
alter table taste_profile enable row level security;
grant select, insert, update, delete on taste_profile to eb_app;
grant select, insert, update, delete on taste_profile to eb_system;
create policy system_all on taste_profile for all to eb_system using (true) with check (true);
create policy own_all on taste_profile for all to eb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));

create table shelf_bag (
  -- App group 6
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null,
  order_item_id   uuid references order_item (id),
  product_id      uuid references product (id),
  coffee_name     text not null,
  roaster_name    text not null,
  roasted_on      date not null,
  grams           integer not null check (grams > 0),
  -- starts at cupsIn(grams), goes down every night (afterADay) and with the brew timer; a tap on + or − is always right
  cups_left       numeric(5,1) not null check (cups_left >= 0),
  state           text not null default 'open' check (state in ('open', 'frozen', 'finished', 'given_away', 'taken_off')),
  would_buy_again boolean,
  note            text check (char_length(note) <= 500),
  finished_at     timestamptz,
  created_at      timestamptz not null default now(),
  counted_on      date not null,
  frozen_on       date,
  frozen_days     integer not null default 0 check (frozen_days >= 0),
  constraint shelf_bag_person foreign key (user_id) references auth_user (id),
  constraint frozen_since check ((state = 'frozen') = (frozen_on is not null)),
  constraint bought_is_a_coffee check (order_item_id is null or product_id is not null)
);
create index shelf_bag_user_idx on shelf_bag (user_id, state);
-- One line of an order is one bag here. The coffees of a set are one bag each.
create unique index shelf_bag_bought_idx on shelf_bag (order_item_id, product_id) where order_item_id is not null;
create index shelf_bag_product_idx on shelf_bag (product_id);
alter table shelf_bag enable row level security;
grant select, insert, update, delete on shelf_bag to eb_app;
grant select, insert, update, delete on shelf_bag to eb_system;
create policy system_all on shelf_bag for all to eb_system using (true) with check (true);
create policy own_all on shelf_bag for all to eb_app
  using (user_id = (select app_user_id())) with check (user_id = (select app_user_id()));

create table brew_log (
  id           uuid primary key default gen_random_uuid(),
  shelf_bag_id uuid not null references shelf_bag (id) on delete cascade,
  user_id      text not null,
  method       text not null check (method in ('pour_over', 'espresso', 'french_press', 'cold_brew', 'v60', 'chemex', 'aeropress', 'drip')),
  coffee_g     numeric(5,1) not null check (coffee_g > 0),
  verdict      text check (verdict in ('sour', 'right', 'bitter')),
  created_at   timestamptz not null default now(),
  constraint brew_log_person foreign key (user_id) references auth_user (id)
);
create index brew_log_user_idx on brew_log (user_id, created_at desc);
create index brew_log_bag_idx on brew_log (shelf_bag_id);
alter table brew_log enable row level security;
grant select, insert, update, delete on brew_log to eb_app;
grant select, insert, update, delete on brew_log to eb_system;
create policy system_all on brew_log for all to eb_system using (true) with check (true);
create policy own_all on brew_log for all to eb_app
  using (user_id = (select app_user_id()))
  with check (user_id = (select app_user_id())
  and exists (select 1 from shelf_bag s where s.id = shelf_bag_id));

-- One question a week after an order: would you buy it again? The roastery sees totals only.
create table taste_answer (
  order_item_id uuid primary key references order_item (id) on delete cascade,
  roastery_id   uuid not null references roastery (id) on delete cascade,
  product_id    uuid not null references product (id) on delete cascade,
  user_id       text,
  again         boolean not null,
  because       text check (because in ('too_sour', 'too_bitter', 'too_dark', 'too_light', 'tasted_old')),
  answered_at   timestamptz not null default now(),
  -- "Peachy as pour-over. Too light for milk." Only for the person who wrote it (Web 3.14).
  note          text check (char_length(note) <= 500)
);
create index taste_answer_product_idx on taste_answer (roastery_id, product_id);
create index taste_answer_person_idx on taste_answer (user_id, product_id) where user_id is not null;
create index taste_answer_coffee_idx on taste_answer (product_id);
alter table taste_answer enable row level security;
grant select, insert, update, delete on taste_answer to eb_system;
create policy system_all on taste_answer for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- The counter
-- ---------------------------------------------------------------------------

-- "I am here" rings in the shop (App C.2 to C.13). All orders of one person at one shop are one ring. Nothing of it stays over night: a row
-- goes with the day, and only `arrival_day` counts how often it rang and how fast somebody answered.
create table arrival (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  -- Their account, or the payment of a guest.
  person      text not null,
  -- counter: they are here. not_found: they are still here, and nobody finds the bag. door: the shop should be open, and is not.
  kind        text not null check (kind in ('counter', 'not_found', 'door')),
  -- When it rang last, and each time that it rang. One order rings three times in an hour and not more.
  rang_at     timestamptz not null,
  rings_at    timestamptz[] not null check (cardinality(rings_at) between 1 and 60),
  -- Somebody in the shop has tapped: "One minute", "We open in 5 minutes".
  seen_at     timestamptz,
  seen_by     text,
  opens_at    timestamptz,
  ended_at    timestamptz,
  -- done: they have the coffee. not_here: "Not here yet". closed: the shop stays closed today. over: twenty minutes, or the day.
  ended_how   text check (ended_how in ('done', 'not_here', 'closed', 'over')),
  constraint arrival_ends_somehow check ((ended_at is null) = (ended_how is null)),
  constraint arrival_was_seen_by_somebody check ((seen_at is null) = (seen_by is null))
);
-- One at a time for each person at each shop.
create unique index arrival_open_idx on arrival (roastery_id, person) where ended_at is null;
create index arrival_old_idx on arrival (rang_at);
create index arrival_roastery_idx on arrival (roastery_id);
alter table arrival enable row level security;
grant select, insert, update, delete on arrival to eb_system;
create policy system_all on arrival for all to eb_system using (true) with check (true);

create table arrival_order (
  arrival_id uuid not null references arrival (id) on delete cascade,
  order_id   uuid not null references orders (id) on delete cascade,
  primary key (arrival_id, order_id)
);
create index arrival_order_order_idx on arrival_order (order_id);
alter table arrival_order enable row level security;
grant select, insert, update, delete on arrival_order to eb_system;
create policy system_all on arrival_order for all to eb_system using (true) with check (true);

create table arrival_day (
  roastery_id uuid not null references roastery (id) on delete cascade,
  day         date not null,
  rings       integer not null default 0 check (rings >= 0),
  -- So many of them somebody has answered, and this many seconds it took all in all.
  answered    integer not null default 0 check (answered >= 0),
  seconds     integer not null default 0 check (seconds >= 0),
  -- In a row until now without an answer. After three the owner hears of it, once a day.
  silent      integer not null default 0 check (silent >= 0),
  primary key (roastery_id, day)
);
alter table arrival_day enable row level security;
grant select, insert, update, delete on arrival_day to eb_system;
create policy system_all on arrival_day for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Phones, tablets and wallets
-- ---------------------------------------------------------------------------

-- A phone or tablet with one of our two apps.
create table device (
  -- App 1.13, 8.17, 8.21, 9.4
  id           uuid primary key default gen_random_uuid(),
  user_id      text not null,
  platform     text not null check (platform in ('ios', 'android')),
  push_token   text not null unique,
  last_seen_at timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  -- A phone that may show our notices. It goes with its sign-in, so "Sign out everywhere else" ends its notices, too.
  session_id   text not null unique references auth_session (id) on delete cascade,
  live_token   text,
  -- One of our widgets stands on its screen. Our server wakes it without a sound when something changes.
  has_widget   boolean not null default false,
  -- The app for customers, or the one for the team of a roastery (docs/decisions/0039). Apple and Google know each app by a name of its
  -- own, so a notice has to go to the right one.
  app          text not null default 'customer' check (app in ('customer', 'roaster')),
  -- Nights go by the clock of the phone: an owner also travels.
  time_zone    text check (char_length(time_zone) <= 60),
  -- A phone that only shows notices is forgotten after sixty days. A week before, it says so once.
  warned_at    timestamptz,
  -- The widgets of the app for roasteries (roasters 9.4). An iPhone lets our server wake an app two or three times an hour, and in a shop
  -- something changes more often than that. So each phone remembers what it was told the last time, and when.
  shop_stamp   text,
  shop_told_at timestamptz,
  constraint device_person foreign key (user_id) references auth_user (id)
);
comment on column device.shop_stamp is 'What the shops of this person looked like when we woke this phone for its widgets the last time';
create index device_user_idx on device (user_id) where user_id is not null;
create index device_roaster_idx on device (user_id) where app = 'roaster';
alter table device enable row level security;
grant select (id, user_id, platform, last_seen_at) on device to eb_app;
grant select, insert, update, delete on device to eb_system;
create policy system_all on device for all to eb_system using (true) with check (true);
create policy own_read on device for select to eb_app using (user_id = (select app_user_id()));

-- On which days a phone of the team was used in a shop, and "Off today". A row is of no use after its day.
create table device_day (
  device_id   uuid not null references device (id) on delete cascade,
  roastery_id uuid not null references roastery (id) on delete cascade,
  day         date not null,
  is_off      boolean not null default false,
  primary key (device_id, roastery_id, day)
);
create index device_day_shop_idx on device_day (roastery_id, day);
alter table device_day enable row level security;
grant select, insert, update, delete on device_day to eb_system;
create policy system_all on device_day for all to eb_system using (true) with check (true);

create table web_link (
  token_hash text primary key,
  user_id    text not null references auth_user (id) on delete cascade,
  session_id text not null references auth_session (id) on delete cascade,
  path       text not null check (path ~ '^/' and char_length(path) <= 500),
  -- Opened on a device of the shop: the page ends with "It is me".
  ends_at    timestamptz,
  until      timestamptz not null,
  used_at    timestamptz
);
create index web_link_old_idx on web_link (until);
create index web_link_user_idx on web_link (user_id);
create index web_link_session_idx on web_link (session_id);
alter table web_link enable row level security;
grant select, insert, update, delete on web_link to eb_system;
create policy system_all on web_link for all to eb_system using (true) with check (true);

create table shop_device (
  id             uuid primary key default gen_random_uuid(),
  -- null: it shows a code, and nobody has said yes yet.
  roastery_id    uuid references roastery (id) on delete cascade,
  user_id        text unique references auth_user (id),
  kind           text not null check (kind in ('tablet', 'phone')),
  platform       text not null check (platform in ('ios', 'android')),
  -- "iPad", "Galaxy Tab A9": what it calls itself.
  model          text not null check (char_length(model) between 1 and 80),
  -- The code on its screen, as letters for whoever types it. It works for ten minutes.
  code           text check (code ~ '^[A-Z0-9]{6}$'),
  code_until     timestamptz,
  -- Only the device that has asked can take the yes.
  secret_hash    text not null,
  asked_at       timestamptz not null,
  added_by       text,
  added_at       timestamptz,
  signed_out_at  timestamptz,
  signed_out_by  text,
  -- Where it is. null: not said yet, and never for a phone.
  place          text check (place in ('counter', 'roaster', 'packing', 'all')),
  number         smallint not null default 1 check (number > 0),
  -- What it does when somebody is at the counter, and when a ready bag was sold. null: as its place needs it.
  when_here      text check (when_here in ('until_tap', 'once', 'show', 'nothing')),
  when_sold      text not null default 'once' check (when_sold in ('once', 'show', 'nothing')),
  prints_sold    boolean not null default false,
  stays_on       boolean not null default true,
  -- "Quiet for an hour", for a tasting. The ring comes back by itself.
  quiet_until    timestamptz,
  -- What it said last about itself.
  seen_at        timestamptz,
  battery        smallint check (battery between 0 and 100),
  is_charging    boolean,
  version        text check (char_length(version) <= 40),
  -- false: too quiet, or not allowed. `sound_goes_to`: a speaker for music instead of its own.
  can_ring       boolean,
  sound_goes_to  text check (char_length(sound_goes_to) <= 80),
  -- It lies behind a cash register that fills the whole screen. A ring comes to it as a notice, and it is not silent.
  is_behind      boolean not null default false,
  told_silent_on date,
  -- "Let it ring now", from the phone of an owner or from our own page.
  ring_asked_at  timestamptz,
  -- "It is me": so long it shows what this person may see.
  acts_for       text references auth_user (id) on delete set null,
  acts_until     timestamptz,
  constraint shop_device_was_added check ((roastery_id is null) = (added_at is null) and (roastery_id is null) = (user_id is null)),
  constraint shop_device_acts_for_a_while check ((acts_for is null) or (acts_until is not null)),
  constraint shop_device_phone_has_no_place check (kind = 'tablet' or place is null)
);
create unique index shop_device_code_idx on shop_device (code) where code is not null;
create index shop_device_person_idx on shop_device (acts_for) where acts_for is not null;
create index shop_device_roastery_idx on shop_device (roastery_id);
alter table shop_device enable row level security;
grant select, insert, update, delete on shop_device to eb_system;
create policy system_all on shop_device for all to eb_system using (true) with check (true);

-- "Is it you, at the counter?" (roasters 8.15). Three times in ten minutes, not more.
create table its_me (
  id          uuid primary key default gen_random_uuid(),
  device_id   uuid not null references shop_device (id) on delete cascade,
  user_id     text not null references auth_user (id) on delete cascade,
  asked_at    timestamptz not null,
  until       timestamptz not null,
  -- Six numbers by email, for whoever does not have the phone there.
  code_hash   text,
  tries       smallint not null default 0,
  answer      text check (answer in ('yes', 'no')),
  answered_at timestamptz
);
create index its_me_device_idx on its_me (device_id, asked_at);
create index its_me_user_idx on its_me (user_id);
alter table its_me enable row level security;
grant select, insert, update, delete on its_me to eb_system;
create policy system_all on its_me for all to eb_system using (true) with check (true);

-- The page Today of the website is open in a browser and can ring, or cannot because nobody has clicked on it yet.
create table browser_page (
  session_id  text primary key references auth_session (id) on delete cascade,
  roastery_id uuid not null references roastery (id) on delete cascade,
  seen_at     timestamptz not null,
  can_ring    boolean not null
);
create index browser_page_shop_idx on browser_page (roastery_id);
alter table browser_page enable row level security;
grant select, insert, update, delete on browser_page to eb_system;
create policy system_all on browser_page for all to eb_system using (true) with check (true);

-- What happened in the shop (roasters 2.8): what we told the team, and what somebody of them has changed. Who sees a line goes by the role.
create table shop_note (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  key         text not null,
  kind        text not null,
  -- The message it came from, and the ids in it. So we can ask later whether it is still true.
  message     text not null,
  about       jsonb not null default '{}',
  -- counter: whoever hands bags over. leads: owner and manager. one: only this person. It never holds an amount.
  audience    text not null check (audience in ('counter', 'leads', 'owner', 'everybody', 'one')),
  user_id     text references auth_user (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 160),
  body        text not null default '' check (char_length(body) <= 300),
  -- The address of its page, as on the website.
  opens       text not null check (opens ~ '^/' and char_length(opens) <= 300),
  created_at  timestamptz not null,
  -- Somebody has answered it, or it is not true any more: then it leaves the lock screen of everybody.
  ended_at    timestamptz,
  unique (roastery_id, key),
  constraint shop_note_for_one_person check ((audience = 'one') = (user_id is not null))
);
create index shop_note_shop_idx on shop_note (roastery_id, created_at desc);
create index shop_note_open_idx on shop_note (created_at) where ended_at is null;
create index shop_note_old_idx on shop_note (created_at);
create index shop_note_user_idx on shop_note (user_id);
alter table shop_note enable row level security;
grant select, insert, update, delete on shop_note to eb_system;
create policy system_all on shop_note for all to eb_system using (true) with check (true);

create table notice (
  id         uuid primary key default gen_random_uuid(),
  user_id    text not null references auth_user (id) on delete cascade,
  -- The same key twice is one notice.
  key        text not null,
  kind       text not null,
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null check (char_length(body) <= 300),
  -- The address of its page, as on the website: "/orders/EB-1042".
  opens      text not null check (opens ~ '^/' and char_length(opens) <= 300),
  -- Its bag stands beside it.
  product_id uuid references product (id) on delete set null,
  created_at timestamptz not null,
  unique (user_id, key)
);
create index notice_user_idx on notice (user_id, created_at desc);
create index notice_old_idx on notice (created_at);
create index notice_product_idx on notice (product_id) where product_id is not null;
alter table notice enable row level security;
grant select on notice to eb_app;
grant select, insert, update, delete on notice to eb_system;
create policy system_all on notice for all to eb_system using (true) with check (true);
create policy own_read on notice for select to eb_app using (user_id = (select app_user_id()));

-- Which messages each person wants (Web 9.4 and 18.9). One row for each switch that was touched. The last ten are the lines of the app. On the
-- website each alert has a second switch, "On your phone", and it is one of these.
create table roastery_alert (
  roastery_id uuid not null references roastery (id) on delete cascade,
  user_id     text not null,
  topic       text not null check (topic in (
    'new_order_each', 'new_orders_daily', 'browser_sound', 'pickup_waiting', 'problem',
    'monday_review', 'order_green', 'bank_low', 'batch_loss', 'tax_date', 'regular_quiet', 'green_price', 'season_dates',
    'here', 'sold', 'question', 'forgotten', 'next_roast', 'new_order', 'happened', 'week', 'money', 'payout')),
  enabled     boolean not null,
  updated_at  timestamptz not null default now(),
  primary key (roastery_id, user_id, topic),
  constraint roastery_alert_person foreign key (user_id) references auth_user (id)
);
create index roastery_alert_user_idx on roastery_alert (user_id);
alter table roastery_alert enable row level security;
grant select, insert, update, delete on roastery_alert to eb_app;
grant select, insert, update, delete on roastery_alert to eb_system;
grant select on roastery_alert to eb_numbers;
create policy system_all on roastery_alert for all to eb_system using (true) with check (true);
create policy own_all on roastery_alert for all to eb_app
  using (user_id = (select app_user_id()))
  with check (user_id = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('member'))::uuid[]));
create policy job_read on roastery_alert for select to eb_numbers using (true);

-- "On vacation": quiet until this day comes. It counts for every shop of this person.
create table on_vacation (
  user_id text primary key references auth_user (id) on delete cascade,
  until   date not null,
  set_at  timestamptz not null
);
alter table on_vacation enable row level security;
grant select, insert, update, delete on on_vacation to eb_system;
create policy system_all on on_vacation for all to eb_system using (true) with check (true);

-- What stands on a lock screen now. An iPhone gives each of them an address of its own. "Not today" and the hand-over end it.
create table live_order (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references orders (id) on delete cascade,
  day            date not null,
  platform       text not null check (platform in ('ios', 'android')),
  -- The phone: a sign-in, or a phone without an account.
  device_id      uuid references device (id) on delete cascade,
  guest_phone_id uuid references guest_phone (id) on delete cascade,
  -- null: it has begun, and the phone has not told us the address yet.
  token          text,
  -- A print of what we sent last. The same words again are not sent. null: it has not begun yet.
  said           text,
  -- At this moment it says something else, or Apple takes it away. Then our server looks once more.
  turns_at       timestamptz,
  created_at     timestamptz not null,
  ended_at       timestamptz,
  ended_how      text check (ended_how in ('not_today', 'done', 'day_over', 'stopped', 'gone', 'unwanted')),
  -- Of a phone that does not show our notices we only know the address of the card itself.
  constraint live_order_is_on_one_phone check (num_nonnulls(device_id, guest_phone_id) = 1 or (num_nonnulls(device_id, guest_phone_id) = 0 and token is not null)),
  constraint live_order_ends_somehow check ((ended_at is null) = (ended_how is null))
);
create unique index live_order_device_idx on live_order (order_id, day, device_id) where device_id is not null;
create unique index live_order_guest_idx on live_order (order_id, day, guest_phone_id) where guest_phone_id is not null;
create unique index live_order_token_idx on live_order (token) where token is not null and ended_at is null;
create index live_order_phone_idx on live_order (device_id) where device_id is not null;
create index live_order_guest_phone_idx on live_order (guest_phone_id) where guest_phone_id is not null;
create index live_order_order_idx on live_order (order_id);
-- What the lock screens ask each minute has two reasons, and the index knew only one of them.
create index live_order_turns_idx on live_order (turns_at) where ended_at is null or said is not null;
alter table live_order enable row level security;
grant select, insert, update, delete on live_order to eb_system;
create policy system_all on live_order for all to eb_system using (true) with check (true);

-- A pickup as a card in the wallet of a phone (App 5.10, decision 0042). One for each order and each of the two wallets. What stands on it
-- is made anew each time from the order itself, so only a print of it is kept here.
create table wallet_card (
  -- The two wallets know the card by it.
  id         uuid primary key default gen_random_uuid(),
  order_id   uuid not null references orders (id) on delete cascade,
  wallet     text not null check (wallet in ('apple', 'google')),
  -- A print of what it says. The same words again are told to nobody. null: nobody has looked at it yet.
  said       text,
  -- When it said something else for the last time. A phone asks: is there a newer one?
  changed_at timestamptz not null,
  -- From then on the hours of another day stand on it.
  turns_at   timestamptz,
  -- Picked up, cancelled or stopped. If the hand-over was a wrong tap, it is a card again.
  ended_at   timestamptz,
  created_at timestamptz not null,
  unique (order_id, wallet)
);
create index wallet_card_turns_idx on wallet_card (turns_at) where ended_at is null;
alter table wallet_card enable row level security;
grant select, insert, update, delete on wallet_card to eb_system;
create policy system_all on wallet_card for all to eb_system using (true) with check (true);

-- iPhones that have such a card. Each gives itself a name for our cards only, and an address at which it hears that something has changed.
-- Google tells its phones itself.
create table wallet_phone (
  card_id    uuid not null references wallet_card (id) on delete cascade,
  device     text not null,
  address    text not null,
  created_at timestamptz not null,
  primary key (card_id, device)
);
create index wallet_phone_device_idx on wallet_phone (device);
alter table wallet_phone enable row level security;
grant select, insert, update, delete on wallet_phone to eb_system;
create policy system_all on wallet_phone for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Cafés and offices
-- ---------------------------------------------------------------------------

create table company (
  id                  uuid primary key default gen_random_uuid(),
  market_id           uuid not null references market (id),
  slug                text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name                text not null check (char_length(name) between 1 and 100),
  kind                text not null check (kind in ('office', 'cafe', 'shop', 'restaurant')),
  drinkers            integer check (drinkers between 1 and 5000),
  -- A café sells the coffee on, by the cup or by the bag. An office drinks it, so its price has sales tax on it.
  sells_it_on         boolean not null,
  street              text not null check (char_length(street) between 1 and 200),
  unit                text check (char_length(unit) <= 100),
  city                text not null check (char_length(city) between 1 and 100),
  region              text not null,
  postal_code         text not null,
  lat                 double precision,
  lng                 double precision,
  deliver_note        text check (char_length(deliver_note) <= 300),
  -- Everything about orders and bills goes here.
  email               citext not null,
  phone               text,
  grind               text not null default 'whole_bean',
  -- The form with which a state believes that somebody sells the coffee on. Each roaster looks at it itself.
  certificate_key     text,
  certificate_sent_at timestamptz,
  created_at          timestamptz not null,
  constraint a_certificate_has_a_day check ((certificate_key is null) = (certificate_sent_at is null)),
  constraint a_place_is_whole check ((lat is null) = (lng is null))
);
create index company_market_idx on company (market_id);
alter table company enable row level security;
-- The company itself, and the roasters it has an account with.
grant select on company to eb_app;
grant select, insert, update, delete on company to eb_system;
create policy system_all on company for all to eb_system using (true) with check (true);
create policy members_read on company for select to eb_app using (id = any (app_company_ids()));

create table company_member (
  company_id uuid not null references company (id) on delete cascade,
  user_id    text not null references auth_user (id) on delete cascade,
  joined_at  timestamptz not null,
  primary key (company_id, user_id)
);
create index company_member_user_idx on company_member (user_id);
alter table company_member enable row level security;
grant select on company_member to eb_app;
grant select, insert, update, delete on company_member to eb_system;
create policy system_all on company_member for all to eb_system using (true) with check (true);
create policy members_read on company_member for select to eb_app using (company_id = any (app_company_ids()));

-- A colleague, or a café that a roaster has typed in. The link in the email carries our signature and the id.
create table company_invite (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references company (id) on delete cascade,
  email       citext not null,
  from_shop   uuid references roastery (id) on delete cascade,
  invited_by  text not null,
  made_at     timestamptz not null,
  accepted_at timestamptz
);
create unique index company_invite_open_idx on company_invite (company_id, email) where accepted_at is null;
create index company_invite_company_idx on company_invite (company_id);
create index company_invite_shop_idx on company_invite (from_shop) where from_shop is not null;
alter table company_invite enable row level security;
grant select (id, company_id, email, from_shop, made_at, accepted_at) on company_invite to eb_app;
grant select, insert, update, delete on company_invite to eb_system;
create policy system_all on company_invite for all to eb_system using (true) with check (true);
create policy members_read on company_invite for select to eb_app using (company_id = any (app_company_ids()));

create table wholesale_shop (
  roastery_id    uuid primary key references roastery (id) on delete cascade,
  -- Companies that find it here may ask. False: only those that it brings.
  takes_new      boolean not null,
  delivers_miles integer check (delivers_miles between 1 and 50),
  ships          boolean not null,
  pickup         boolean not null,
  samples        boolean not null,
  -- For accounts that pay the roaster and not us. It stands on the bill.
  how_to_pay     text check (char_length(how_to_pay) <= 500),
  -- What they said yes to. Later numbers count for later accounts, after another yes.
  first_bps      integer not null check (first_bps between 0 and 10000),
  later_bps      integer not null check (later_bps between 0 and 10000),
  first_months   integer not null check (first_months between 0 and 60),
  agreed_by      text not null,
  agreed_at      timestamptz not null,
  updated_at     timestamptz not null,
  constraint coffee_gets_there_somehow check (delivers_miles is not null or ships or pickup)
);
alter table wholesale_shop enable row level security;
grant select on wholesale_shop to eb_app;
grant select, insert, update, delete on wholesale_shop to eb_system;
create policy system_all on wholesale_shop for all to eb_system using (true) with check (true);
create policy team_reads on wholesale_shop for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));

create table wholesale_account (
  id               uuid primary key default gen_random_uuid(),
  roastery_id      uuid not null references roastery (id),
  company_id       uuid not null references company (id),
  status           text not null check (status in ('asked', 'open', 'declined', 'closed')),
  brought_by       text not null check (brought_by in ('roastery', 'eightblocks')),
  -- here: one bill a month from us, for all roasters together. month and delivery: a bill of the roaster, paid to the roaster.
  pays             text not null check (pays in ('here', 'month', 'delivery')),
  pay_days         integer check (pay_days between 1 and 90),
  first_bps        integer not null check (first_bps between 0 and 10000),
  later_bps        integer not null check (later_bps between 0 and 10000),
  first_until      date,
  -- The day on the certificate that this roaster holds. The file is the one it looked at. Without a file it lies on paper there.
  certificate_from date,
  certificate_key  text,
  -- Only the roaster reads it.
  note             text check (char_length(note) <= 1000),
  asked_words      text check (char_length(asked_words) <= 500),
  asked_at         timestamptz not null,
  opened_at        timestamptz,
  ended_at         timestamptz,
  -- A certificate for selling coffee on counts for three years. A month before its end the business and the roaster hear about it, once.
  -- Here stands the day of the certificate that they heard about. A new one has another day, and its end is told again.
  told_end_of      date,
  unique (roastery_id, company_id),
  constraint days_belong_to_a_delivery check ((pays = 'delivery') = (pay_days is not null)),
  constraint ours_pay_here check (brought_by = 'roastery' or pays = 'here'),
  constraint open_has_a_day check (status <> 'open' or opened_at is not null)
);
create index wholesale_account_company_idx on wholesale_account (company_id);
alter table wholesale_account enable row level security;
-- What a roaster writes about an account, and what we take, is nothing for the company.
grant select (id, roastery_id, company_id, status, pays, pay_days, certificate_from, asked_words, asked_at, opened_at, ended_at)
  on wholesale_account to eb_app;
grant select, insert, update, delete on wholesale_account to eb_system;
create policy system_all on wholesale_account for all to eb_system using (true) with check (true);
create policy team_reads on wholesale_account for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
create policy members_read on wholesale_account for select to eb_app using (company_id = any (app_company_ids()));
create policy their_roasters_read on company for select to eb_app
  using (exists (select 1 from wholesale_account a
  where a.company_id = company.id and a.roastery_id = any (app_roastery_ids('staff'))));

-- The price list. One bag has five pounds. A blend that only one account gets has no list price.
create table wholesale_coffee (
  id              uuid primary key default gen_random_uuid(),
  roastery_id     uuid not null references roastery (id) on delete cascade,
  -- Null: a blend that nobody can buy in the shop. It is roasted on every roast day.
  product_id      uuid references product (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 100),
  price_cents     integer check (price_cents > 0),
  only_account_id uuid references wholesale_account (id) on delete cascade,
  sort_order      integer not null default 0,
  created_at      timestamptz not null,
  -- Off the list. Orders and bills still name it.
  removed_at      timestamptz,
  -- When the shop roasts it, among its other coffees. null: nobody has sorted it yet.
  roast_place     smallint check (roast_place > 0),
  constraint a_list_price_or_one_account check ((only_account_id is null) = (price_cents is not null))
);
create index wholesale_coffee_shop_idx on wholesale_coffee (roastery_id);
create unique index wholesale_coffee_once_idx on wholesale_coffee (roastery_id, product_id)
  where removed_at is null and product_id is not null and only_account_id is null;
create index wholesale_coffee_product_idx on wholesale_coffee (product_id) where product_id is not null;
create index wholesale_coffee_account_idx on wholesale_coffee (only_account_id) where only_account_id is not null;
alter table wholesale_coffee enable row level security;
grant select on wholesale_coffee to eb_app;
grant select, insert, update, delete on wholesale_coffee to eb_system;
create policy system_all on wholesale_coffee for all to eb_system using (true) with check (true);
create policy team_reads on wholesale_coffee for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));

create table wholesale_own_price (
  account_id  uuid not null references wholesale_account (id) on delete cascade,
  coffee_id   uuid not null references wholesale_coffee (id) on delete cascade,
  roastery_id uuid not null references roastery (id) on delete cascade,
  price_cents integer not null check (price_cents > 0),
  primary key (account_id, coffee_id)
);
create index wholesale_own_price_coffee_idx on wholesale_own_price (coffee_id);
create index wholesale_own_price_roastery_idx on wholesale_own_price (roastery_id);
alter table wholesale_own_price enable row level security;
grant select on wholesale_own_price to eb_app;
grant select, insert, update, delete on wholesale_own_price to eb_system;
create policy system_all on wholesale_own_price for all to eb_system using (true) with check (true);
create policy team_reads on wholesale_own_price for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));

create table wholesale_regular (
  id           uuid primary key default gen_random_uuid(),
  account_id   uuid not null references wholesale_account (id),
  roastery_id  uuid not null references roastery (id),
  company_id   uuid not null references company (id),
  every_weeks  smallint not null check (every_weeks in (1, 2, 4)),
  -- A day of its rhythm. Every other one is so many weeks before or after it.
  anchor_on    date not null,
  status       text not null default 'active' check (status in ('active', 'paused', 'stopped')),
  paused_until date,
  created_at   timestamptz not null,
  stopped_at   timestamptz,
  constraint only_a_pause_has_a_day check (paused_until is null or status = 'paused'),
  constraint stopped_has_a_time check ((status = 'stopped') = (stopped_at is not null))
);
create index wholesale_regular_account_idx on wholesale_regular (account_id);
create index wholesale_regular_roastery_idx on wholesale_regular (roastery_id);
create index wholesale_regular_company_idx on wholesale_regular (company_id);
alter table wholesale_regular enable row level security;
grant select on wholesale_regular to eb_app;
grant select, insert, update, delete on wholesale_regular to eb_system;
create policy system_all on wholesale_regular for all to eb_system using (true) with check (true);
create policy team_reads on wholesale_regular for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
create policy members_read on wholesale_regular for select to eb_app using (company_id = any (app_company_ids()));

create table wholesale_regular_line (
  regular_id uuid not null references wholesale_regular (id) on delete cascade,
  coffee_id  uuid not null references wholesale_coffee (id),
  bags       integer not null check (bags between 1 and 200),
  primary key (regular_id, coffee_id)
);
create index wholesale_regular_line_coffee_idx on wholesale_regular_line (coffee_id);
alter table wholesale_regular_line enable row level security;
grant select on wholesale_regular_line to eb_app;
grant select, insert, update, delete on wholesale_regular_line to eb_system;
create policy system_all on wholesale_regular_line for all to eb_system using (true) with check (true);
create policy with_its_order on wholesale_regular_line for select to eb_app
  using (exists (select 1 from wholesale_regular r where r.id = regular_id));

create table wholesale_bill (
  id            uuid primary key default gen_random_uuid(),
  number        text not null default 'W-'::text || nextval('wholesale_bill_number') unique,
  company_id    uuid not null references company (id),
  -- Null: ours, for all roasters together.
  roastery_id   uuid references roastery (id),
  -- The month that it collects. Null: one delivery.
  month         text check (month ~ '^[0-9]{4}-[0-9]{2}$'),
  -- open: the month is not over, and it still grows.
  status        text not null check (status in ('open', 'due', 'on_its_way', 'paid', 'void')),
  issued_on     date,
  due_on        date not null,
  payment_id    text unique,
  payment_try   integer not null default 0,
  -- The company says that it has sent the money, or a bank transfer through us runs.
  on_its_way_at timestamptz,
  paid_at       timestamptz,
  paid_with     text check (paid_with in ('card', 'bank', 'outside')),
  reminded_at   timestamptz,
  reminders     integer not null default 0,
  created_at    timestamptz not null,
  -- The same for the invoice of a business. Nothing comes off it and nothing leaves it meanwhile.
  paying_since  timestamptz,
  constraint issued_when_it_is_whole check (status = 'open' or issued_on is not null),
  constraint paid_is_whole check ((status = 'paid') = (paid_at is not null and paid_with is not null)),
  constraint ours_is_monthly check (roastery_id is not null or month is not null)
);
create unique index wholesale_bill_collects_idx on wholesale_bill
  (company_id, coalesce(roastery_id, '00000000-0000-0000-0000-000000000000'::uuid), month) where status = 'open';
create index wholesale_bill_company_idx on wholesale_bill (company_id, created_at desc);
create index wholesale_bill_due_idx on wholesale_bill (due_on) where status in ('open', 'due');
create index wholesale_bill_paying_idx on wholesale_bill (paying_since) where paying_since is not null;
create index wholesale_bill_roastery_idx on wholesale_bill (roastery_id) where roastery_id is not null;
alter table wholesale_bill enable row level security;
-- A bill for several roasters is for the company. Each roaster hears its own part from the server.
grant select on wholesale_bill to eb_app;
grant select, insert, update, delete on wholesale_bill to eb_system;
create policy system_all on wholesale_bill for all to eb_system using (true) with check (true);
create policy members_read on wholesale_bill for select to eb_app using (company_id = any (app_company_ids()));
create policy team_reads on wholesale_bill for select to eb_app using (roastery_id = any (app_roastery_ids('numbers')));

create table wholesale_order (
  id           uuid primary key default gen_random_uuid(),
  number       text not null default 'B-'::text || nextval('wholesale_order_number') unique,
  account_id   uuid not null references wholesale_account (id),
  roastery_id  uuid not null references roastery (id),
  company_id   uuid not null references company (id),
  kind         text not null check (kind in ('order', 'regular', 'event', 'sample')),
  -- asked: the roaster has not said yes. out: it left the shop, so it stands on a bill.
  status       text not null check (status in ('asked', 'placed', 'out', 'cancelled', 'declined')),
  regular_id   uuid references wholesale_regular (id),
  planned_on   date,
  roast_id     uuid references roast (id) on delete set null,
  roast_on     date,
  -- Until then the company can change it: orders for its roast close.
  open_until   timestamptz,
  gets_there   text not null check (gets_there in ('delivery', 'shipping', 'pickup')),
  goes_out_on  date,
  grind        text not null,
  ship_to      jsonb not null,
  event_on     date,
  people       integer check (people between 1 and 20000),
  words        text check (char_length(words) <= 1000),
  coffee_cents integer not null check (coffee_cents >= 0),
  tax_bps      integer not null check (tax_bps between 0 and 10000),
  tax_cents    integer not null check (tax_cents >= 0),
  tax_filed_by text not null check (tax_filed_by in ('roastery', 'eightblocks')),
  -- Our commission on this one, frozen with it.
  fee_bps      integer not null check (fee_bps between 0 and 10000),
  fee_cents    integer not null default 0 check (fee_cents >= 0),
  -- Null: typed by the roaster after a call or a text.
  placed_by    text,
  placed_at    timestamptz,
  told_at      timestamptz,
  out_at       timestamptz,
  tracking     text check (char_length(tracking) <= 60),
  ended_at     timestamptz,
  ended_by     text check (ended_by in ('company', 'roastery', 'clock')),
  because      text check (char_length(because) <= 500),
  bill_id      uuid references wholesale_bill (id),
  created_at   timestamptz not null,
  -- Nobody pressed "It went out" on the day that a business was promised its coffee. We ask the shop once, on the next morning. From then
  -- on this turn of a regular order holds up no other: the coffee of next week is roasted anyway (docs/WHOLESALE.md, part 8).
  asked_out_at timestamptz,
  -- What a stop has taken out of an order before it left: both sides read it on its page. If it had left all the same, it comes back into
  -- it.
  taken_out    jsonb not null default '[]',
  constraint an_event_has_a_day check ((kind = 'event') = (event_on is not null)),
  constraint a_regular_has_a_day check ((kind = 'regular') = (regular_id is not null and planned_on is not null)),
  constraint a_sample_is_free check (kind <> 'sample' or (coffee_cents = 0 and tax_cents = 0)),
  constraint out_has_a_time check ((status = 'out') = (out_at is not null)),
  constraint ended_says_who check ((status in ('cancelled', 'declined')) = (ended_at is not null and ended_by is not null)),
  constraint a_bill_holds_what_went_out check (bill_id is null or status = 'out')
);
create index wholesale_order_shop_idx on wholesale_order (roastery_id, goes_out_on) where status in ('asked', 'placed');
create index wholesale_order_company_idx on wholesale_order (company_id, created_at desc);
create index wholesale_order_roast_idx on wholesale_order (roast_id) where roast_id is not null;
create index wholesale_order_bill_idx on wholesale_order (bill_id) where bill_id is not null;
create index wholesale_order_out_idx on wholesale_order (roastery_id, out_at) where status = 'out';
create unique index wholesale_order_planned_idx on wholesale_order (regular_id, planned_on) where regular_id is not null;
-- One turn of a regular order at a time waits for its day.
create unique index wholesale_order_turn_idx on wholesale_order (regular_id)
  where status = 'placed' and regular_id is not null and asked_out_at is null;
create index wholesale_order_forgotten_idx on wholesale_order (goes_out_on)
  where status = 'placed' and asked_out_at is null;
-- Cafés and offices
create index wholesale_order_roastery_idx on wholesale_order (roastery_id, created_at);
create index wholesale_order_account_idx on wholesale_order (account_id);
alter table wholesale_order enable row level security;
grant select (id, number, account_id, roastery_id, company_id, kind, status, regular_id, planned_on, roast_id, roast_on,
  open_until, gets_there, goes_out_on, grind, ship_to, event_on, people, words, coffee_cents, tax_bps, tax_cents, tax_filed_by,
  placed_by, placed_at, told_at, out_at, tracking, ended_at, ended_by, because, bill_id, created_at) on wholesale_order to eb_app;
grant select, insert, update, delete on wholesale_order to eb_system;
create policy system_all on wholesale_order for all to eb_system using (true) with check (true);
create policy team_reads on wholesale_order for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
create policy members_read on wholesale_order for select to eb_app using (company_id = any (app_company_ids()));

create table wholesale_order_line (
  id              bigint generated always as identity primary key,
  order_id        uuid not null references wholesale_order (id) on delete cascade,
  coffee_id       uuid not null references wholesale_coffee (id),
  product_id      uuid references product (id) on delete set null,
  name            text not null,
  bags            integer not null check (bags between 1 and 200),
  grams           integer not null check (grams > 0),
  price_cents     integer not null check (price_cents >= 0),
  -- "All roasted" can say another day than the planned one: the evening before, or a day late. That day stands on the bags for a café too,
  -- so it is found when that roast is stopped, and nobody serves it (docs/PROBLEMS.md, part 4). Until somebody says it, the planned day
  -- counts.
  roasted_on      date,
  said_roasted_at timestamptz,
  -- The roast that has made it. Its order can go on into another one, with the coffees that are not done yet.
  made_in         uuid references roast (id),
  -- It came off the invoice because of this one. So it comes off once, also if the same roast is stopped twice.
  stop_id         uuid references batch_stop (id),
  unique (order_id, coffee_id),
  constraint wholesale_order_line_roasted_check check ((roasted_on is null) = (said_roasted_at is null))
);
create index wholesale_order_line_coffee_idx on wholesale_order_line (coffee_id);
create index wholesale_order_line_product_idx on wholesale_order_line (product_id) where product_id is not null;
create index wholesale_order_line_made_in_idx on wholesale_order_line (made_in) where made_in is not null;
create index wholesale_order_line_stop_idx on wholesale_order_line (stop_id) where stop_id is not null;
alter table wholesale_order_line enable row level security;
grant select on wholesale_order_line to eb_app;
grant select, insert, update, delete on wholesale_order_line to eb_system;
create policy system_all on wholesale_order_line for all to eb_system using (true) with check (true);
create policy with_its_order on wholesale_order_line for select to eb_app
  using (exists (select 1 from wholesale_order o where o.id = order_id));

-- Something was wrong with a delivery. It comes off its bill, or off the next one if that is paid.
create table wholesale_credit (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references wholesale_order (id),
  roastery_id  uuid not null references roastery (id),
  company_id   uuid not null references company (id),
  coffee_cents integer not null check (coffee_cents > 0),
  tax_cents    integer not null check (tax_cents >= 0),
  fee_cents    integer not null default 0 check (fee_cents >= 0),
  because      text not null check (char_length(because) between 1 and 300),
  bill_id      uuid references wholesale_bill (id),
  given_by     text not null,
  given_at     timestamptz not null
);
create index wholesale_credit_order_idx on wholesale_credit (order_id);
create index wholesale_credit_bill_idx on wholesale_credit (bill_id) where bill_id is not null;
create index wholesale_credit_roastery_idx on wholesale_credit (roastery_id);
create index wholesale_credit_company_idx on wholesale_credit (company_id, roastery_id);
alter table wholesale_credit enable row level security;
grant select (id, order_id, roastery_id, company_id, coffee_cents, tax_cents, because, bill_id, given_at) on wholesale_credit to
  eb_app;
grant select, insert, update, delete on wholesale_credit to eb_system;
create policy system_all on wholesale_credit for all to eb_system using (true) with check (true);
create policy team_reads on wholesale_credit for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
create policy members_read on wholesale_credit for select to eb_app using (company_id = any (app_company_ids()));

-- What each roaster got of a bill that was paid here. Frozen with the payment.
create table wholesale_bill_part (
  bill_id        uuid not null references wholesale_bill (id),
  roastery_id    uuid not null references roastery (id),
  coffee_cents   integer not null check (coffee_cents >= 0),
  tax_cents      integer not null,
  -- The part of the tax that we send to the state, as each order on it says. The roaster sends the rest.
  our_tax_cents  integer not null,
  fee_cents      integer not null,
  card_fee_cents integer not null check (card_fee_cents >= 0),
  primary key (bill_id, roastery_id),
  -- Something came off a delivery that was paid already, so it waits for the next bill of this roaster. It brings its tax and our
  -- commission along. If nothing on that bill is taxed anymore, or our commission is lower by then, more of the two comes back than stands
  -- on the bill. The coffee itself never goes below zero, and neither does what is paid.
  constraint wholesale_bill_part_is_paid check (coffee_cents + tax_cents >= 0)
);
create index wholesale_bill_part_shop_idx on wholesale_bill_part (roastery_id);
alter table wholesale_bill_part enable row level security;
grant select, insert, update, delete on wholesale_bill_part to eb_system;
create policy system_all on wholesale_bill_part for all to eb_system using (true) with check (true);

-- A blend that only one café gets has no page here, so it is no `product`. Somebody weighs and roasts it all the same (roasters 4.1, rule
-- 52). Its batches stay in a table of their own, because what it loses says nothing about any coffee of the shop.
create table cafe_batch (
  roast_id    uuid not null references roast (id) on delete cascade,
  coffee_id   uuid not null references wholesale_coffee (id) on delete cascade,
  number      smallint not null check (number > 0),
  roastery_id uuid not null references roastery (id) on delete cascade,
  -- null: it was only ticked off.
  green_lb    numeric(6,2) check (green_lb > 0),
  -- null: it is in the roaster, or nobody has weighed it afterwards.
  roasted_lb  numeric(6,2) check (roasted_lb >= 0),
  weighed_at  timestamptz not null,
  weighed_by  text not null,
  primary key (roast_id, coffee_id, number),
  constraint cafe_batch_loses check (roasted_lb is null or roasted_lb <= green_lb)
);
create index cafe_batch_shop_idx on cafe_batch (roastery_id);
create index cafe_batch_coffee_idx on cafe_batch (coffee_id);
alter table cafe_batch enable row level security;
grant select, insert, update, delete on cafe_batch to eb_app;
grant select, insert, update, delete on cafe_batch to eb_system;
create policy system_all on cafe_batch for all to eb_system using (true) with check (true);
create policy team_all on cafe_batch for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

-- ---------------------------------------------------------------------------
-- The numbers of an owner
-- ---------------------------------------------------------------------------

create table numbers_setting (
  roastery_id         uuid primary key references roastery (id) on delete cascade,
  started_at          timestamptz not null default now(),
  start_done_at       timestamptz,
  -- "Tell me before the bank falls under this."
  cash_floor_cents    integer not null default 0 check (cash_floor_cents >= 0),
  -- Part of what was kept that is put aside for income tax. The owner or the accountant sets it.
  income_tax_bps      integer check (income_tax_bps between 0 and 6000),
  -- How often the state wants a return, from the state's own letter. Null: we show what is usual.
  sales_tax_every     text check (sales_tax_every in ('month', 'quarter', 'year')),
  -- Rent and wages carry the drinks too. What milk, cups and pastries take from each dollar of them.
  sells_drinks_too    boolean not null default false,
  drinks_cost_bps     integer not null default 3000 check (drinks_cost_bps between 0 and 10000),
  updated_at          timestamptz not null default now(),
  -- A typed "$798 to cafés" says nothing about pounds, and a pound costs them about half of what the counter takes. Null: we take half and
  -- say "about".
  wholesale_lb_cents  integer check (wholesale_lb_cents > 0),
  wholesale_bag_lb    numeric(5,2) not null default 5 check (wholesale_bag_lb > 0),
  wholesale_bag_cents integer check (wholesale_bag_cents >= 0)
);
alter table numbers_setting enable row level security;
grant select, insert, update, delete on numbers_setting to eb_app;
grant select on numbers_setting to eb_numbers;
create policy numbers_read on numbers_setting for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on numbers_setting for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on numbers_setting for select to eb_numbers using (true);

create table place_rate (
  -- what a sale costs at their own register and on their own website
  roastery_id        uuid not null references roastery (id) on delete cascade,
  place              text not null check (place in ('counter', 'website')),
  card_rate_bps      integer not null check (card_rate_bps between 0 and 2000),
  card_fixed_cents   integer not null default 0 check (card_fixed_cents between 0 and 500),
  -- What the shop pays itself for one mailed order: the box, and the postage when it ships free.
  box_cents          integer not null default 0 check (box_cents >= 0),
  free_postage_cents integer not null default 0 check (free_postage_cents >= 0),
  updated_at         timestamptz not null default now(),
  primary key (roastery_id, place)
);
alter table place_rate enable row level security;
grant select, insert, update, delete on place_rate to eb_app;
grant select on place_rate to eb_numbers;
create policy numbers_read on place_rate for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on place_rate for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on place_rate for select to eb_numbers using (true);

create table supplier (
  -- importers, bag printers, the landlord
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  name        text not null,
  contact     text,
  email       citext,
  -- Days from an order until it stands in the shop.
  lead_days   smallint not null default 14 check (lead_days between 0 and 120),
  pay_when    text not null default 'on_order' check (pay_when in ('on_order', 'on_arrival', 'net_15', 'net_30')),
  created_at  timestamptz not null default now(),
  unique (roastery_id, name)
);
alter table supplier enable row level security;
grant select, insert, update, delete on supplier to eb_app;
grant select on supplier to eb_numbers;
create policy numbers_read on supplier for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on supplier for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on supplier for select to eb_numbers using (true);

-- What each kind does to "kept" is decided in packages/core/src/business/costs.ts (TREATMENT), and a test compares the two lists. Green,
-- bags and postage are counted with each bag that is sold. Sales tax, income tax, the owner's pay and paying back a loan leave the bank and
-- are no cost of the week.
create table receipt (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  file_key    text not null,
  came_by     text not null check (came_by in ('photo', 'email', 'upload')),
  from_whom   text,
  -- What a computer read from the picture. A person says yes before it counts.
  was_read    jsonb not null default '{}',
  status      text not null default 'waiting' check (status in ('waiting', 'used', 'not_a_cost')),
  -- seven years, for the tax office
  keep_until  date not null,
  created_at  timestamptz not null default now()
);
create index receipt_waiting_idx on receipt (roastery_id) where status = 'waiting';
create index receipt_roastery_idx on receipt (roastery_id, created_at);
alter table receipt enable row level security;
-- An invoice forwarded to costs.eightblocks.market waits here until a person says yes.
grant select, insert, update, delete on receipt to eb_app;
grant select, insert on receipt to eb_numbers;
create policy numbers_read on receipt for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on receipt for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on receipt for select to eb_numbers using (true);
create policy job_insert on receipt for insert to eb_numbers
  with check (came_by = 'email' and status = 'waiting');

create table green_lot (
  -- one green coffee in the shop (Web 16.4, 16.6)
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  supplier_id uuid references supplier (id),
  name        text not null,
  lot_code    text,
  harvest     text,
  bag_lb      numeric(6,1) not null default 132 check (bag_lb > 0),
  safety_days smallint not null default 7 check (safety_days between 0 and 60),
  -- The importer has no more of it. The page must not promise the coffee for longer.
  is_last     boolean not null default false,
  closed_on   date,
  created_at  timestamptz not null default now()
);
create index green_lot_supplier_idx on green_lot (supplier_id) where supplier_id is not null;
create index green_lot_roastery_idx on green_lot (roastery_id);
alter table green_lot enable row level security;
grant select, insert, update, delete on green_lot to eb_app;
grant select on green_lot to eb_numbers;
create policy team_read on green_lot for select to eb_app
  using ((roastery_id = any ((select app_roastery_ids('staff'))::uuid[])) or (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[])));
create policy manager_write on green_lot for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on green_lot for select to eb_numbers using (true);
create trigger same_roastery before insert or update on green_lot
  for each row execute function same_roastery('supplier_id:supplier');

create table coffee_made_of (
  -- "60% Brazil, 40% Sumatra"
  product_id   uuid not null references product (id) on delete cascade,
  green_lot_id uuid not null references green_lot (id) on delete cascade,
  roastery_id  uuid not null references roastery (id) on delete cascade,
  share_bps    integer not null check (share_bps between 1 and 10000),
  primary key (product_id, green_lot_id)
);
create index coffee_made_of_lot_idx on coffee_made_of (green_lot_id);
create index coffee_made_of_roastery_idx on coffee_made_of (roastery_id);
alter table coffee_made_of enable row level security;
grant select, insert, update, delete on coffee_made_of to eb_app;
grant select on coffee_made_of to eb_numbers;
create policy team_read on coffee_made_of for select to eb_app
  using ((roastery_id = any ((select app_roastery_ids('staff'))::uuid[])) or (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[])));
create policy manager_write on coffee_made_of for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on coffee_made_of for select to eb_numbers using (true);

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
create trigger same_roastery before insert or update on coffee_made_of
  for each row execute function same_roastery('product_id:product', 'green_lot_id:green_lot');

create table bag_cost (
  -- what a size costs besides the beans
  product_variant_id uuid primary key references product_variant (id) on delete cascade,
  roastery_id        uuid not null references roastery (id) on delete cascade,
  -- bag, valve, label
  packaging_cents    integer not null check (packaging_cents >= 0),
  -- when it is mailed
  box_cents          integer not null default 0 check (box_cents >= 0),
  updated_at         timestamptz not null default now()
);
create index bag_cost_roastery_idx on bag_cost (roastery_id);
alter table bag_cost enable row level security;
grant select, insert, update, delete on bag_cost to eb_app;
grant select on bag_cost to eb_numbers;
create policy numbers_read on bag_cost for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on bag_cost for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on bag_cost for select to eb_numbers using (true);
create trigger same_roastery before insert or update on bag_cost
  for each row execute function same_roastery('product_variant_id:product_variant');

create table coffee_loss (
  -- weight lost in the roaster
  product_id  uuid primary key references product (id) on delete cascade,
  roastery_id uuid not null references roastery (id) on delete cascade,
  loss_bps    integer not null check (loss_bps between 0 and 4000),
  -- usual: light 12, medium 15, dark 20 percent. weighed: the median of their own batches.
  comes_from  text not null default 'usual' check (comes_from in ('usual', 'typed', 'weighed')),
  updated_at  timestamptz not null default now()
);
create index coffee_loss_roastery_idx on coffee_loss (roastery_id);
alter table coffee_loss enable row level security;
grant select, insert, update, delete on coffee_loss to eb_app;
grant select, insert, update on coffee_loss to eb_numbers;
create policy numbers_read on coffee_loss for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on coffee_loss for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on coffee_loss for select to eb_numbers using (true);
create policy job_insert on coffee_loss for insert to eb_numbers with check (comes_from = 'weighed');
-- a typed number is the owner's
create policy job_update on coffee_loss for update to eb_numbers
  using (comes_from <> 'typed') with check (comes_from = 'weighed');
create trigger same_roastery before insert or update on coffee_loss
  for each row execute function same_roastery('product_id:product');

create table green_purchase (
  -- ordered, on its way, arrived
  id              uuid primary key default gen_random_uuid(),
  roastery_id     uuid not null references roastery (id) on delete cascade,
  green_lot_id    uuid not null references green_lot (id) on delete cascade,
  pounds          numeric(8,1) not null check (pounds >= 0),
  -- delivered
  cents_per_lb    integer not null,
  ordered_on      date,
  expected_on     date,
  arrived_on      date,
  receipt_id      uuid,
  added_by        text not null,
  created_at      timestamptz not null default now(),
  -- Whoever unloads it can say so, without seeing a price.
  arrived_said_by text,
  -- The price is still missing: "They are here" came first.
  needs_price     boolean not null default false,
  corrected_at    timestamptz,
  corrected_by    text,
  constraint green_purchase_receipt_fkey foreign key (receipt_id) references receipt (id) on delete set null,
  check (coalesce(ordered_on, arrived_on) is not null),
  constraint green_purchase_cents_per_lb_check check (cents_per_lb > 0 or (needs_price and cents_per_lb = 0))
);
create index green_purchase_lot_idx on green_purchase (green_lot_id, arrived_on desc);
create index green_purchase_receipt_idx on green_purchase (receipt_id) where receipt_id is not null;
create index green_purchase_roastery_idx on green_purchase (roastery_id);
alter table green_purchase enable row level security;
grant select, insert, update, delete on green_purchase to eb_app;
grant select on green_purchase to eb_numbers;
create policy numbers_read on green_purchase for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on green_purchase for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on green_purchase for select to eb_numbers using (true);
create trigger same_roastery before insert or update on green_purchase
  for each row execute function same_roastery('green_lot_id:green_lot', 'receipt_id:receipt');

create table green_count (
  -- "Count the shelf"
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  green_lot_id uuid not null references green_lot (id) on delete cascade,
  counted_at   timestamptz not null default now(),
  pounds       numeric(8,1) not null check (pounds >= 0),
  -- what we had expected, to show the difference later
  books_pounds numeric(8,1),
  counted_by   text not null
);
create index green_count_lot_idx on green_count (green_lot_id, counted_at desc);
create index green_count_roastery_idx on green_count (roastery_id);
alter table green_count enable row level security;
grant select, insert, update, delete on green_count to eb_app;
grant select on green_count to eb_numbers;
create policy team_read on green_count for select to eb_app
  using ((roastery_id = any ((select app_roastery_ids('staff'))::uuid[])) or (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[])));
create policy manager_write on green_count for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on green_count for select to eb_numbers using (true);
create policy staff_count on green_count for insert to eb_app
  with check (counted_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create trigger same_roastery before insert or update on green_count
  for each row execute function same_roastery('green_lot_id:green_lot');

create table roasted_count (
  -- bags on the shelf, counted once for the end of the year
  id                 uuid primary key default gen_random_uuid(),
  roastery_id        uuid not null references roastery (id) on delete cascade,
  product_variant_id uuid not null references product_variant (id) on delete cascade,
  counted_on         date not null,
  bags               integer not null check (bags >= 0),
  counted_by         text not null,
  unique (product_variant_id, counted_on)
);
create index roasted_count_roastery_idx on roasted_count (roastery_id);
alter table roasted_count enable row level security;
grant select, insert, update, delete on roasted_count to eb_app;
grant select on roasted_count to eb_numbers;
create policy team_read on roasted_count for select to eb_app
  using ((roastery_id = any ((select app_roastery_ids('staff'))::uuid[])) or (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[])));
create policy manager_write on roasted_count for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on roasted_count for select to eb_numbers using (true);
create policy staff_count on roasted_count for insert to eb_app
  with check (counted_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create trigger same_roastery before insert or update on roasted_count
  for each row execute function same_roastery('product_variant_id:product_variant');

-- Coffee nobody paid for (Web 18.8): tastings, gifts, a burnt batch, bags that got too old. Its beans and bags cost money in the week it
-- happened. What nobody wrote down shows up at the next count.
create table coffee_not_sold (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  -- null: a bit of everything
  product_id  uuid references product (id) on delete set null,
  on_date     date not null,
  -- roasted
  pounds      numeric(6,1) not null check (pounds > 0),
  because     text not null check (because in ('tasting', 'gift', 'burnt', 'too_old', 'other')),
  added_by    text not null,
  created_at  timestamptz not null default now()
);
create index coffee_not_sold_idx on coffee_not_sold (roastery_id, on_date);
create index coffee_not_sold_product_idx on coffee_not_sold (product_id) where product_id is not null;
alter table coffee_not_sold enable row level security;
grant select, insert, update, delete on coffee_not_sold to eb_app;
grant select on coffee_not_sold to eb_numbers;
create policy team_read on coffee_not_sold for select to eb_app
  using ((roastery_id = any ((select app_roastery_ids('staff'))::uuid[])) or (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[])));
create policy manager_write on coffee_not_sold for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on coffee_not_sold for select to eb_numbers using (true);
create policy staff_add on coffee_not_sold for insert to eb_app
  with check (added_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create trigger same_roastery before insert or update on coffee_not_sold
  for each row execute function same_roastery('product_id:product');

create table own_problem (
  -- Web 14.6: from their counter, website or a café
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  place       text not null check (place in ('counter', 'website', 'wholesale')),
  happened_on date not null,
  kind        text not null check (kind in ('wrong_grind', 'wrong_coffee', 'torn_bag', 'burnt_or_stale', 'late', 'other')),
  product_id  uuid references product (id),
  roasted_on  date,
  solved_with text not null check (solved_with in ('new_bag', 'money_back', 'sorry')),
  cost_cents  integer not null default 0 check (cost_cents >= 0),
  note        text check (char_length(note) <= 500),
  added_by    text not null,
  created_at  timestamptz not null default now()
);
create index own_problem_roastery_idx on own_problem (roastery_id, happened_on desc);
create index own_problem_product_idx on own_problem (product_id) where product_id is not null;
alter table own_problem enable row level security;
grant select, insert, update, delete on own_problem to eb_app;
grant select on own_problem to eb_numbers;
create policy team_read on own_problem for select to eb_app
  using ((roastery_id = any ((select app_roastery_ids('staff'))::uuid[])) or (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[])));
create policy manager_write on own_problem for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on own_problem for select to eb_numbers using (true);
create policy staff_add on own_problem for insert to eb_app
  with check (added_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create trigger same_roastery before insert or update on own_problem
  for each row execute function same_roastery('product_id:product');

create table own_customer (
  -- people from the shop's own website and card
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  email       citext not null,
  name        text,
  -- Only what the file says they agreed to. We never write to anybody without it.
  may_write   boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (roastery_id, email)
);
alter table own_customer enable row level security;
grant select, insert, update, delete on own_customer to eb_app;
create policy manager_all on own_customer for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- Everything here is about the owner's own business, so our own code cannot read it. Only the job that writes the review sees which ones
-- there are. It reads and writes the numbers as the person who pressed "Connect".
create table connection (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  source        text not null check (source in ('shopify', 'square', 'bank')),
  -- "blue-door.myshopify.com", a seller at Square, an account at the bank as our payment company calls it
  external_id   text not null check (char_length(external_id) between 1 and 200),
  name          text not null check (char_length(name) between 1 and 200),
  -- For which of their places it speaks. A bank is no place where anything is sold.
  places        text[] not null default '{}' check (places <@ array['counter', 'website']),
  takes_people  boolean not null default false,
  -- From this day on. What was before stays as it was typed or uploaded.
  starts_on     date not null,
  -- Everything until then is here. Null: the first reading is not through yet.
  pulled_until  timestamptz,
  -- A long reading goes on from here. Null: none is going on.
  reading_from  timestamptz,
  pulled_at     timestamptz,
  -- What a bank says is in the account
  balance_cents integer,
  trouble       text check (trouble in ('silent', 'signed_out', 'left')),
  trouble_since timestamptz,
  connected_by  text not null,
  connected_at  timestamptz not null,
  ended_at      timestamptz,
  constraint a_place_or_a_bank check ((source = 'bank') = (cardinality(places) = 0)),
  constraint trouble_has_a_day check ((trouble is null) = (trouble_since is null))
);
create unique index connection_once_idx on connection (roastery_id, source, external_id) where ended_at is null;
create index connection_runs_idx on connection (pulled_at) where ended_at is null;
create index connection_roastery_idx on connection (roastery_id);
alter table connection enable row level security;
-- The job looks for the ones that are due, and writes down why one does not work.
grant select, insert, update on connection to eb_app;
grant select on connection to eb_numbers;
grant update (pulled_at, trouble, trouble_since, ended_at) on connection to eb_numbers;
create policy numbers_read on connection for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on connection for insert to eb_app
  with check (connected_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_change on connection for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on connection for select to eb_numbers using (true);
create policy job_notes on connection for update to eb_numbers using (true) with check (true);

-- The keys to the other side, closed with a key of ours that is not in the database. They say nothing about money, so our own code holds
-- them, and no person ever reads them.
create table connection_key (
  connection_id uuid primary key references connection (id) on delete cascade,
  sealed        text not null,
  saved_at      timestamptz not null
);
alter table connection_key enable row level security;
grant select, insert, update, delete on connection_key to eb_system;
create policy system_all on connection_key for all to eb_system using (true) with check (true);

create table store_link (
  -- their own store, looked at once a night
  roastery_id            uuid primary key references roastery (id) on delete cascade,
  kind                   text not null default 'shopify_feed' check (kind = 'shopify_feed'),
  url                    text not null,
  looks_every_night      boolean not null default true,
  -- null: always ask
  take_price_up_to_cents integer check (take_price_up_to_cents > 0),
  last_looked_at         timestamptz,
  last_error             text,
  created_at             timestamptz not null default now(),
  -- After three nights without an answer we stop looking at a shop's own store, and Web 8.20 says so.
  silent_nights          integer not null default 0 check (silent_nights >= 0)
);
alter table store_link enable row level security;
grant select, insert, update, delete on store_link to eb_app;
grant select, insert, update, delete on store_link to eb_system;
create policy system_all on store_link for all to eb_system using (true) with check (true);
create policy manager_all on store_link for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

create table store_change (
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  -- null for a coffee we do not have
  product_id  uuid references product (id) on delete cascade,
  import_ref  text not null,
  kind        text not null check (kind in ('price', 'sold_out', 'back', 'new_coffee', 'gone')),
  here        jsonb,
  there       jsonb not null,
  status      text not null default 'waiting' check (status in ('waiting', 'taken', 'not_now', 'outdated')),
  -- 'rule' when a small price change was taken by itself
  decided_by  text,
  decided_at  timestamptz,
  found_at    timestamptz not null default now(),
  check ((status = 'waiting') = (decided_at is null))
);
create unique index store_change_waiting_idx on store_change (roastery_id, import_ref, kind) where status = 'waiting';
create index store_change_product_idx on store_change (product_id) where product_id is not null;
create index store_change_roastery_idx on store_change (roastery_id);
alter table store_change enable row level security;
grant select on store_change to eb_app;
grant select, insert, update, delete on store_change to eb_system;
create policy system_all on store_change for all to eb_system using (true) with check (true);
create policy manager_read on store_change for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- The lines of such a file hold the owner's amounts. So they wait in a table that our own code cannot read, not in the file store, and they
-- go away the moment the orders are in.
create table business_file (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  kind          text not null check (kind in ('sales', 'roast_log')),
  place         text check (place in ('counter', 'website', 'wholesale')),
  source        text not null check (source in ('shopify', 'square', 'squarespace', 'wix', 'woocommerce', 'csv')),
  name          text not null check (char_length(name) <= 200),
  -- as it came. Empty once everything is in
  sheet         jsonb,
  -- these days have a number now, also the ones without a sale
  covers_from   date,
  covers_until  date,
  brought       integer not null default 0,
  sent_by       text not null,
  sent_at       timestamptz not null default now(),
  done_at       timestamptz,
  -- A connection keeps one done "file" for each place, which speaks for every day until the last answer. So every sum that knows files
  -- knows it, too. Orders with a name that nobody has explained yet wait in a second one, like in a file (Web 18.7).
  connection_id uuid references connection (id) on delete set null,
  check ((kind = 'sales') = (place is not null)),
  constraint business_file_check1 check (done_at is null or sheet is null)
);
create index business_file_idx on business_file (roastery_id, sent_at desc);
create unique index business_file_of_a_connection_idx on business_file (connection_id, place) where done_at is not null;
create unique index business_file_waits_idx on business_file (connection_id, place) where done_at is null;
create index business_file_connection_idx on business_file (connection_id) where connection_id is not null;
alter table business_file enable row level security;
-- The lines of a file can hold names of customers. The nightly job needs to know that a file is there, and not what is in it.
grant select, insert, update, delete on business_file to eb_app;
grant delete on business_file to eb_numbers;
grant select (id, roastery_id, kind, place, source, name, covers_from, covers_until, brought, sent_at, done_at, connection_id) on
  business_file to eb_numbers;
create policy numbers_read on business_file for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy job_read on business_file for select to eb_numbers using (true);
create policy job_tidies on business_file for delete to eb_numbers using (done_at is null);
-- Whoever sends a file is written down. Any other manager may answer what is in it, and finish it.
create policy manager_sends on business_file for insert to eb_app
  with check (sent_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_change on business_file for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_drop on business_file for delete to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- What counts as a sale is in docs/NUMBERS.md: without tax and tips, minus refunds, a gift card when it is used, wholesale on the day the
-- coffee goes out, ours on the day it is handed over.
create table sales_total (
  -- one number for one place and a few days
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  place        text not null check (place in ('counter', 'website', 'wholesale', 'other')),
  -- Kept apart, so drinks do not blur what the coffee brings, and because the state taxes them differently.
  what         text not null default 'coffee' check (what in ('coffee', 'drinks_and_food', 'goods')),
  starts_on    date not null,
  ends_on      date not null,
  -- without sales tax and shipping
  amount_cents integer not null check (amount_cents >= 0),
  bags         integer check (bags >= 0),
  typed_by     text not null,
  updated_at   timestamptz not null default now(),
  constraint sales_total_no_overlap exclude using gist (roastery_id with =, place with =, what with =, daterange(starts_on, ends_on, '[]') with &&),
  check (ends_on >= starts_on and ends_on - starts_on <= 366)
);
-- The numbers of an owner
create index sales_total_roastery_idx on sales_total (roastery_id, ends_on);
alter table sales_total enable row level security;
grant select, insert, update, delete on sales_total to eb_app;
grant select on sales_total to eb_numbers;
create policy numbers_read on sales_total for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on sales_total for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on sales_total for select to eb_numbers using (true);

create table imported_order (
  -- from their Shopify, Square or register file
  id               uuid primary key default gen_random_uuid(),
  roastery_id      uuid not null references roastery (id) on delete cascade,
  place            text not null check (place in ('counter', 'website', 'wholesale')),
  external_id      text not null,
  sold_at          timestamptz not null,
  -- without tax and shipping; negative for a refund
  amount_cents     integer not null,
  own_customer_id  uuid references own_customer (id) on delete set null,
  created_at       timestamptz not null default now(),
  mailed           boolean not null default false,
  -- the shop paid it itself
  free_postage     boolean not null default false,
  business_file_id uuid references business_file (id) on delete set null,
  unique (roastery_id, place, external_id)
);
create index imported_order_time_idx on imported_order (roastery_id, sold_at);
create index imported_order_person_idx on imported_order (own_customer_id) where own_customer_id is not null;
create index imported_order_file_idx on imported_order (business_file_id) where business_file_id is not null;
alter table imported_order enable row level security;
grant select, insert, update, delete on imported_order to eb_app;
grant select on imported_order to eb_numbers;
create policy numbers_read on imported_order for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on imported_order for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on imported_order for select to eb_numbers using (true);
create trigger same_roastery before insert or update on imported_order
  for each row execute function same_roastery('own_customer_id:own_customer');

create table imported_order_line (
  id                bigint generated always as identity primary key,
  imported_order_id uuid not null references imported_order (id) on delete cascade,
  roastery_id       uuid not null references roastery (id) on delete cascade,
  product_id        uuid references product (id) on delete set null,
  name              text not null,
  what              text not null default 'coffee' check (what in ('coffee', 'drinks_and_food', 'goods')),
  grams             integer check (grams > 0),
  quantity          integer not null check (quantity <> 0),
  amount_cents      integer not null
);
create index imported_order_line_order_idx on imported_order_line (imported_order_id);
create index imported_order_line_product_idx on imported_order_line (product_id) where product_id is not null;
create index imported_order_line_roastery_idx on imported_order_line (roastery_id);
alter table imported_order_line enable row level security;
grant select, insert, update, delete on imported_order_line to eb_app;
grant select on imported_order_line to eb_numbers;
create policy numbers_read on imported_order_line for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on imported_order_line for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on imported_order_line for select to eb_numbers using (true);
create trigger same_roastery before insert or update on imported_order_line
  for each row execute function same_roastery('imported_order_id:imported_order', 'product_id:product');

create table wholesale_customer (
  id                 uuid primary key default gen_random_uuid(),
  roastery_id        uuid not null references roastery (id) on delete cascade,
  name               text not null,
  email              citext,
  -- A café sells the coffee on, so it pays no sales tax here. An office drinks it, so it does (Web 17.5).
  sells_it_on        boolean not null default true,
  -- The proof, Form CRT-61. Without it the state takes the sale for a taxed one. It is renewed every three years.
  resale_certificate text not null default 'missing' check (resale_certificate in ('missing', 'asked', 'have')),
  certificate_from   date,
  certificate_key    text,
  created_at         timestamptz not null default now(),
  unique (roastery_id, name),
  constraint certificate_has_a_date check (resale_certificate <> 'have' or certificate_from is not null)
);
alter table wholesale_customer enable row level security;
grant select, insert, update, delete on wholesale_customer to eb_app;
grant select on wholesale_customer to eb_numbers;
create policy numbers_read on wholesale_customer for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on wholesale_customer for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on wholesale_customer for select to eb_numbers using (true);

-- What went to somebody who drinks it, typed once for each return. From 1.2 on the invoices know it.
create table wholesale_taxed (
  wholesale_customer_id uuid not null references wholesale_customer (id) on delete cascade,
  roastery_id           uuid not null references roastery (id) on delete cascade,
  period_start          date not null,
  amount_cents          integer not null check (amount_cents >= 0),
  typed_by              text not null,
  primary key (wholesale_customer_id, period_start)
);
create index wholesale_taxed_roastery_idx on wholesale_taxed (roastery_id);
alter table wholesale_taxed enable row level security;
grant select, insert, update, delete on wholesale_taxed to eb_app;
grant select on wholesale_taxed to eb_numbers;
create policy numbers_read on wholesale_taxed for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on wholesale_taxed for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on wholesale_taxed for select to eb_numbers using (true);
create trigger same_roastery before insert or update on wholesale_taxed
  for each row execute function same_roastery('wholesale_customer_id:wholesale_customer');

-- One message to a regular who went quiet (Web 15.8), and then 90 days of silence about it. These addresses are closed to our own code, and
-- who said "stop" is closed to the shop. So the message leaves in the request itself, in the owner's name, and this row is what allows it:
-- the database looks at both sides.
create table regular_message (
  id               uuid primary key default gen_random_uuid(),
  roastery_id      uuid not null references roastery (id) on delete cascade,
  own_customer_id  uuid references own_customer (id) on delete cascade,
  -- somebody who follows them here
  user_id          text,
  -- the same fingerprint as in email_off
  email_hash       text not null,
  body             text not null check (char_length(body) between 1 and 1000),
  -- a button that puts it in the bag
  with_usual_order boolean not null default false,
  sent_by          text not null,
  sent_at          timestamptz not null default now(),
  constraint regular_message_person foreign key (user_id) references auth_user (id),
  check ((own_customer_id is null) <> (user_id is null))
);
create index regular_message_once_idx on regular_message (roastery_id, email_hash, sent_at desc);
create index regular_message_customer_idx on regular_message (own_customer_id) where own_customer_id is not null;
create index regular_message_user_idx on regular_message (user_id) where user_id is not null;
alter table regular_message enable row level security;
-- what was sent was sent, and the 90 days count
grant select, insert on regular_message to eb_app;
create policy manager_all on regular_message for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

create function regular_may_hear() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('regular ' || new.roastery_id || new.email_hash, 0));
  new.sent_at := now();
  if not exists (select 1 from own_customer c where c.id = new.own_customer_id and c.may_write)
     and not exists (select 1 from roastery_follow f join customer k on k.id = f.customer_id
                     where k.user_id = new.user_id and f.roastery_id = new.roastery_id) then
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
create trigger same_roastery before insert or update on regular_message
  for each row execute function same_roastery('own_customer_id:own_customer');

create table regular_cost (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  name         text not null,
  category     text not null check (category in (
    'green', 'bags_labels', 'rent', 'wages', 'power_gas', 'repairs', 'software', 'phone_internet', 'cleaning',
    'accountant', 'insurance', 'license', 'postage', 'equipment', 'marketing', 'other', 'loan_interest',
    'loan_payback', 'owner_pay', 'sales_tax', 'income_tax')),
  amount_cents integer not null check (amount_cents > 0),
  every        text not null check (every in ('week', 'month', 'quarter', 'year')),
  next_on      date not null,
  -- A new rent is a new row, so the weeks before it stay as they were. Null: it was always there.
  starts_on    date,
  ended_on     date,
  created_at   timestamptz not null default now()
);
create index regular_cost_roastery_idx on regular_cost (roastery_id);
alter table regular_cost enable row level security;
grant select, insert, update, delete on regular_cost to eb_app;
grant select on regular_cost to eb_numbers;
create policy numbers_read on regular_cost for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on regular_cost for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on regular_cost for select to eb_numbers using (true);

create table expense (
  id              uuid primary key default gen_random_uuid(),
  roastery_id     uuid not null references roastery (id) on delete cascade,
  paid_on         date not null,
  paid_to         text not null,
  category        text not null check (category in (
    'green', 'bags_labels', 'rent', 'wages', 'power_gas', 'repairs', 'software', 'phone_internet', 'cleaning',
    'accountant', 'insurance', 'license', 'postage', 'equipment', 'marketing', 'other', 'loan_interest',
    'loan_payback', 'owner_pay', 'sales_tax', 'income_tax')),
  -- negative: money that came back
  amount_cents    integer not null check (amount_cents <> 0),
  note            text check (char_length(note) <= 500),
  -- A roaster or a grinder: counted bit by bit over the years it lasts. Null counts it at once.
  lasts_years     smallint check (lasts_years between 1 and 30),
  regular_cost_id uuid references regular_cost (id) on delete set null,
  receipt_id      uuid unique references receipt (id) on delete set null,
  added_by        text not null,
  created_at      timestamptz not null default now(),
  constraint only_things_last check (lasts_years is null or category = 'equipment')
);
create index expense_roastery_idx on expense (roastery_id, paid_on desc);
create index expense_regular_cost_idx on expense (regular_cost_id) where regular_cost_id is not null;
alter table expense enable row level security;
grant select, insert, update, delete on expense to eb_app;
grant select on expense to eb_numbers;
create policy numbers_read on expense for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on expense for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on expense for select to eb_numbers using (true);
create trigger same_roastery before insert or update on expense
  for each row execute function same_roastery('regular_cost_id:regular_cost', 'receipt_id:receipt');

-- Money that left the bank, until it stands among the costs.
create table bank_line (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  connection_id uuid not null references connection (id) on delete cascade,
  external_id   text not null,
  left_on       date not null,
  amount_cents  integer not null check (amount_cents > 0),
  description   text not null check (char_length(description) <= 500),
  -- waits: nobody has said what it was for. known: it was among the costs already. a_cost: it became one.
  status        text not null default 'waits' check (status in ('waits', 'known', 'a_cost', 'not_a_cost')),
  expense_id    uuid references expense (id) on delete set null,
  created_at    timestamptz not null,
  unique (connection_id, external_id)
);
create index bank_line_waits_idx on bank_line (roastery_id, left_on desc) where status = 'waits';
create unique index bank_line_expense_idx on bank_line (expense_id) where expense_id is not null;
create index bank_line_roastery_idx on bank_line (roastery_id);
alter table bank_line enable row level security;
grant select, insert, update, delete on bank_line to eb_app;
create policy numbers_read on bank_line for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on bank_line for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

create table payee_memory (
  -- "Roaster Parts Co." is always a repair
  roastery_id uuid not null references roastery (id) on delete cascade,
  paid_to     citext not null,
  category    text not null,
  primary key (roastery_id, paid_to)
);
alter table payee_memory enable row level security;
grant select, insert, update, delete on payee_memory to eb_app;
grant select on payee_memory to eb_numbers;
create policy numbers_read on payee_memory for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on payee_memory for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on payee_memory for select to eb_numbers using (true);

create table bank_balance (
  -- typed on Monday, for the cash plan
  roastery_id  uuid not null references roastery (id) on delete cascade,
  on_date      date not null,
  amount_cents integer not null,
  typed_by     text not null,
  primary key (roastery_id, on_date)
);
alter table bank_balance enable row level security;
grant select, insert, update, delete on bank_balance to eb_app;
grant select on bank_balance to eb_numbers;
create policy numbers_read on bank_balance for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on bank_balance for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on bank_balance for select to eb_numbers using (true);

create table tax_filing (
  -- what they told us they filed
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  period_start date not null,
  period_end   date not null,
  due_on       date not null,
  -- the lines as we showed them that day
  sheet        jsonb not null,
  filed_on     date,
  paid_cents   integer check (paid_cents >= 0),
  confirmation text,
  unique (roastery_id, period_start),
  check (period_end > period_start)
);
alter table tax_filing enable row level security;
grant select, insert, update, delete on tax_filing to eb_app;
grant select on tax_filing to eb_numbers;
create policy numbers_read on tax_filing for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on tax_filing for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on tax_filing for select to eb_numbers using (true);

create table tax_aside (
  -- "I moved $252", and the four payments a year
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  kind         text not null check (kind in ('put_aside', 'paid')),
  on_date      date not null,
  amount_cents integer not null check (amount_cents > 0),
  for_due_date date,
  added_by     text not null,
  created_at   timestamptz not null default now()
);
create index tax_aside_roastery_idx on tax_aside (roastery_id, on_date);
alter table tax_aside enable row level security;
grant select, insert, update, delete on tax_aside to eb_app;
grant select on tax_aside to eb_numbers;
create policy numbers_read on tax_aside for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on tax_aside for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on tax_aside for select to eb_numbers using (true);

create table tax_year (
  -- the folder for the accountant, and what only the owner knows
  roastery_id      uuid not null references roastery (id) on delete cascade,
  year             smallint not null check (year between 2020 and 2100),
  miles            integer check (miles >= 0),
  home_office_sqft integer check (home_office_sqft >= 0),
  sent_at          timestamptz,
  primary key (roastery_id, year)
);
alter table tax_year enable row level security;
grant select, insert, update, delete on tax_year to eb_app;
grant select on tax_year to eb_numbers;
create policy numbers_read on tax_year for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on tax_year for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on tax_year for select to eb_numbers using (true);

create table plan_event (
  -- a market, a holiday, a new café
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  name        text not null,
  starts_on   date not null,
  ends_on     date,
  again       text not null default 'once' check (again in ('once', 'every_week', 'every_month', 'every_year')),
  extra_bags  integer not null default 0,
  -- null: the usual mix
  product_id  uuid references product (id) on delete set null,
  added_by    text not null,
  created_at  timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on)
);
create index plan_event_roastery_idx on plan_event (roastery_id, starts_on);
create index plan_event_product_idx on plan_event (product_id) where product_id is not null;
alter table plan_event enable row level security;
grant select, insert, update, delete on plan_event to eb_app;
grant select on plan_event to eb_numbers;
create policy numbers_read on plan_event for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on plan_event for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on plan_event for select to eb_numbers using (true);
create trigger same_roastery before insert or update on plan_event
  for each row execute function same_roastery('product_id:product');

create table calendar_feed (
  -- "Put it in my calendar": dates and names, never an amount
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  user_id     text not null,
  token_hash  text not null unique,
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz,
  constraint calendar_feed_person foreign key (user_id) references auth_user (id)
);
create index calendar_feed_user_idx on calendar_feed (user_id);
create index calendar_feed_roastery_idx on calendar_feed (roastery_id);
alter table calendar_feed enable row level security;
grant select, insert, update, delete on calendar_feed to eb_app;
grant select on calendar_feed to eb_numbers;
create policy numbers_read on calendar_feed for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on calendar_feed for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on calendar_feed for select to eb_numbers using (true);

create table timeline_note (
  -- "Rain all Saturday"
  id          uuid primary key default gen_random_uuid(),
  roastery_id uuid not null references roastery (id) on delete cascade,
  on_date     date not null,
  about       text not null check (about in ('weather', 'price', 'event', 'holiday', 'broken', 'other')),
  body        text not null check (char_length(body) between 1 and 500),
  every_year  boolean not null default false,
  added_by    text not null,
  created_at  timestamptz not null default now()
);
create index timeline_note_roastery_idx on timeline_note (roastery_id, on_date desc);
alter table timeline_note enable row level security;
grant select, insert, update, delete on timeline_note to eb_app;
grant select on timeline_note to eb_numbers;
create policy numbers_read on timeline_note for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on timeline_note for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on timeline_note for select to eb_numbers using (true);

create table goal (
  -- one at a time
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  -- kept in a week
  amount_cents integer not null check (amount_cents > 0),
  by_date      date not null,
  created_at   timestamptz not null default now(),
  ended_at     timestamptz
);
create unique index goal_open_idx on goal (roastery_id) where ended_at is null;
create index goal_roastery_idx on goal (roastery_id);
alter table goal enable row level security;
grant select, insert, update, delete on goal to eb_app;
grant select on goal to eb_numbers;
create policy numbers_read on goal for select to eb_app using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on goal for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on goal for select to eb_numbers using (true);

create table month_note (
  -- two notes at the end of a month, shown next to the following one
  roastery_id uuid not null references roastery (id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  went_well   text check (char_length(went_well) <= 1000),
  to_change   text check (char_length(to_change) <= 1000),
  updated_at  timestamptz not null default now(),
  primary key (roastery_id, month)
);
alter table month_note enable row level security;
grant select, insert, update, delete on month_note to eb_app;
grant select on month_note to eb_numbers;
create policy numbers_read on month_note for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on month_note for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on month_note for select to eb_numbers using (true);

-- The numbers are kept as they were shown. A late file makes a new edition instead of quietly changing what the owner read, and the page
-- says that it changed.
create table weekly_review (
  roastery_id uuid not null references roastery (id) on delete cascade,
  week_start  date not null check (extract(isodow from week_start) = 1),
  edition     smallint not null default 1 check (edition > 0),
  numbers     jsonb not null,
  -- places without a number: "at least $480"
  missing     text[] not null default '{}',
  prepared_at timestamptz not null default now(),
  opened_at   timestamptz,
  finished_at timestamptz,
  primary key (roastery_id, week_start, edition)
);
alter table weekly_review enable row level security;
grant select on weekly_review to eb_app;
grant update (opened_at, finished_at) on weekly_review to eb_app;
grant select, insert on weekly_review to eb_numbers;
create policy review_read on weekly_review for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('review'))::uuid[]));
create policy manager_marks on weekly_review for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on weekly_review for select to eb_numbers using (true);
create policy job_insert on weekly_review for insert to eb_numbers with check (true);

create table review_step (
  -- "Three things for this week"
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  week_start    date not null,
  -- The same names as STEPS in packages/core/src/business/steps.ts. A test compares them.
  kind          text not null check (kind in (
    'order_green', 'sales_tax', 'income_tax', 'tax_rate', 'license', 'page_date', 'cash_tight',
    'renewal', 'season', 'batch_loss', 'problem_pattern', 'quiet_regulars', 'raise_price', 'menu_order',
    'two_pound', 'coffee_set', 'bill_jumped', 'make_it_exact')),
  -- which coffee or bill, so two coffees to order are two things
  about         text not null default '',
  -- the last day it helps. Empty for a tip
  due_on        date,
  detail        jsonb not null,
  -- what it brings or saves, when we can say
  worth_cents   integer,
  answer        text check (answer in ('done', 'not_now', 'gone')),
  answered_at   timestamptz,
  -- "Not now" waits four weeks, "Remind me in June" waits until June
  show_again_on date,
  unique (roastery_id, week_start, kind, about)
);
alter table review_step enable row level security;
-- What the nightly job writes: the review, its three things, and a loss that comes from the scale.
grant select, insert, update, delete on review_step to eb_app;
grant select, insert, update on review_step to eb_numbers;
create policy numbers_read on review_step for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));
create policy manager_write on review_step for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy job_read on review_step for select to eb_numbers using (true);
create policy job_insert on review_step for insert to eb_numbers with check (true);
create policy job_update on review_step for update to eb_numbers using (true) with check (true);

-- ---------------------------------------------------------------------------
-- Messages and jobs
-- ---------------------------------------------------------------------------

-- A change writes its event in the same transaction. The worker delivers it.
create table outbox (
  id           bigint generated always as identity primary key,
  kind         text not null,
  payload      jsonb not null,
  available_at timestamptz not null default now(),
  delivered_at timestamptz,
  attempts     integer not null default 0,
  last_error   text,
  created_at   timestamptz not null default now(),
  -- One word from the tap to the email (docs/PRINCIPLES.md, part 5). Every request has a word of its own. It stands in each line of the
  -- log, on the message that a change puts in line, and on the email that comes of it. When a customer writes "I got no mail", one search
  -- shows where it stopped. Every transaction says its word (`withActor`), so no writer has to think of it.
  trace        text default NULLIF(current_setting('app.trace', true), '')
);
create index outbox_waiting_idx on outbox (available_at, id) where delivered_at is null;
create index outbox_old_idx on outbox (delivered_at) where delivered_at is not null;
alter table outbox enable row level security;
grant select, insert, update, delete on outbox to eb_system;
grant insert (kind, payload, available_at) on outbox to eb_numbers;
create policy system_all on outbox for all to eb_system using (true) with check (true);
-- The job that reads the numbers may say this, too. It names the shop and the paper, and nothing of what stands on it.
create policy job_insert on outbox for insert to eb_numbers
  with check (kind in ('week_ready', 'month_ready', 'number_missing', 'order_green', 'tax_date', 'cash_low',
  'source_stopped', 'invoice_came')
  and only_ids_and_dates(payload));

-- What we sent, so nothing is ever sent twice and support can see it.
create table message_sent (
  id           bigint generated always as identity primary key,
  -- For example 'ready:<order id>:email'. "phone:…#1" has to lie between "phone:…#" and "phone:…$", so that a notice is found again when somebody
  -- has taken care of it. A database that sorts like a dictionary, as PostgreSQL does in Docker and at Amazon, puts it behind both.
  dedupe_key   text collate "C" not null,
  template     text not null,
  channel      text not null check (channel in ('email', 'push', 'sms')),
  recipient    text,
  order_id     uuid references orders (id),
  provider_ref text,
  opened_at    timestamptz,
  bounced_at   timestamptz,
  created_at   timestamptz not null default now(),
  trace        text default NULLIF(current_setting('app.trace', true), ''),
  -- One message for each person: the second owner of a shop has a line of their own.
  constraint message_sent_once unique (dedupe_key, recipient)
);
create index message_sent_order_idx on message_sent (order_id) where order_id is not null;
create index message_sent_old_idx on message_sent (created_at);
create index message_sent_ref_idx on message_sent (provider_ref) where provider_ref is not null;
create index message_sent_recipient_idx on message_sent (lower(recipient));
alter table message_sent enable row level security;
grant select, insert, update, delete on message_sent to eb_system;
create policy system_all on message_sent for all to eb_system using (true) with check (true);

-- At 8:00 am people hear about the roasters they follow, about a coffee they waited for, and once about a coffee that was new to them
-- (docs/JOBS_AND_MESSAGES.md, parts 2 and 3). One message a day is the most. This remembers what somebody has heard, so nobody hears the
-- same thing twice.
create table told (
  -- a fingerprint of the address, as in email_off. Never the address
  who         text not null,
  -- 'roast:<id>', 'coffee:<id>', 'opened:<shop>', 'again:<coffee>', 'after:<order>'
  about       text not null,
  roastery_id uuid references roastery (id) on delete cascade,
  told_on     date not null,
  primary key (who, about)
);
create index told_old_idx on told (told_on);
create index told_roastery_idx on told (roastery_id) where roastery_id is not null;
alter table told enable row level security;
grant select, insert, update, delete on told to eb_system;
create policy system_all on told for all to eb_system using (true) with check (true);

-- Pressing "Pay" twice, or a phone that lost its signal, never charges twice.
create table idempotency_key (
  key          text primary key,
  actor        text not null,
  request_hash text not null,
  response     jsonb,
  created_at   timestamptz not null default now()
);
create index idempotency_key_old_idx on idempotency_key (created_at);
alter table idempotency_key enable row level security;
grant select, insert, update, delete on idempotency_key to eb_system;
create policy system_all on idempotency_key for all to eb_system using (true) with check (true);

-- Timed work (docs/JOBS_AND_MESSAGES.md, part 2). One row for each job: when it is due next, and who has it now. A job may run late or
-- twice without harm, so a worker that dies only costs a few minutes.
create table job (
  name        text primary key,
  due_at      timestamptz not null default '2000-01-01 00:00:00-08'::timestamp with time zone,
  taken_until timestamptz,
  last_run_at timestamptz,
  last_error  text,
  failures    integer not null default 0
);
alter table job enable row level security;
grant select, insert, update, delete on job to eb_system;
create policy system_all on job for all to eb_system using (true) with check (true);

-- Switches for a bad day (Web 10.22).
create table switch (
  key        text primary key,
  enabled    boolean not null,
  value      text,
  changed_by text not null default 'migration',
  changed_at timestamptz not null default now()
);
alter table switch enable row level security;
-- The app and the site must know when orders are off.
grant select (key, enabled, value) on switch to eb_app;
grant select, insert, update, delete on switch to eb_system;
create policy system_all on switch for all to eb_system using (true) with check (true);
create policy public_read on switch for select to eb_app using (true);

-- ---------------------------------------------------------------------------
-- What happened, for us
-- ---------------------------------------------------------------------------

-- Who changed what. Append-only for everyone (Web 10.17).
create table audit_log (
  id          bigint generated always as identity primary key,
  actor       text not null,
  action      text not null,
  target_kind text not null,
  target_id   text not null,
  before      jsonb,
  after       jsonb,
  created_at  timestamptz not null default now(),
  -- Who changed what (Web 10.17): one word for the kind of change, and why. The page makes the sentence.
  because     text check (char_length(because) <= 500)
);
create index audit_log_target_idx on audit_log (target_kind, target_id, id desc);
alter table audit_log enable row level security;
grant select, insert on audit_log to eb_system;
create policy system_all on audit_log for all to eb_system using (true) with check (true);

-- Limits against misuse (docs/JOBS_AND_MESSAGES.md, part 6). How often something was asked for since the beginning of an hour or a day. The
-- key names what, and for whom: a shop, a person, or a fingerprint of an address on the network that is another one every day. The address
-- itself is never written down.
create table call_count (
  key   text not null,
  since timestamptz not null,
  n     integer not null default 1,
  primary key (key, since)
);
create index call_count_old_idx on call_count (since);
alter table call_count enable row level security;
grant select, insert, update, delete on call_count to eb_system;
create policy system_all on call_count for all to eb_system using (true) with check (true);

-- A company that we lean on did not answer. More than three times in ten minutes wakes one of us.
create table trouble (
  id   bigint generated always as identity primary key,
  -- 'Stripe', 'EasyPost', 'Resend'
  what text not null,
  at   timestamptz not null default now()
);
create index trouble_at_idx on trouble (at);
alter table trouble enable row level security;
grant select, insert, delete on trouble to eb_system;
create policy system_all on trouble for all to eb_system using (true) with check (true);

-- A mistake of ours: a page, a call or a job stopped where it should not. The page says "we already know about it", and this is how. One
-- row for each fault, however often it comes. It says where, and what the program said, and nothing about whom it hit
-- (docs/JOBS_AND_MESSAGES.md, parts 4 and 5).
create table mistake (
  id       uuid primary key default gen_random_uuid(),
  side     text not null check (side in ('api', 'worker', 'website', 'browser', 'app')),
  -- 'POST /v1/shop/checkout', '/[market]/roasters/[slug]', 'job payouts'
  place    text not null,
  -- 'TypeError: x is not a function'
  said     text not null,
  times    integer not null default 1 check (times > 0),
  first_at timestamptz not null,
  last_at  timestamptz not null,
  -- of the last time: the word to look for in the log
  trace    text,
  -- of the last time, from a browser: 'Safari on iPhone'
  device   text,
  -- one of us said so. If it comes back, it is open again
  fixed_at timestamptz,
  unique (side, place, said),
  check (first_at <= last_at)
);
create index mistake_last_idx on mistake (last_at);
alter table mistake enable row level security;
grant select, insert, update, delete on mistake to eb_system;
create policy system_all on mistake for all to eb_system using (true) with check (true);

-- ---------------------------------------------------------------------------
-- What the jobs and the pages ask the database itself
-- ---------------------------------------------------------------------------

-- One person has one opinion about a coffee, however many bags it was. Under five of them a shop could guess who said what, and five bags
-- of one person are still one person.
create function app_taste_totals(shop uuid)
  returns table (product_id uuid, answers integer, again integer, too_sour integer, too_bitter integer,
                 too_dark integer, too_light integer, tasted_old integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    with said as (
      select distinct on (a.product_id, who.person) a.product_id, a.again, a.because
      from taste_answer a
      join order_item i on i.id = a.order_item_id
      join orders o on o.id = i.order_id
      cross join lateral (select coalesce(a.user_id, o.customer_id::text, a.order_item_id::text)) as who (person)
      where a.roastery_id = shop
      order by a.product_id, who.person, a.answered_at desc
    )
    select s.product_id, count(*)::int, count(*) filter (where s.again)::int,
           count(*) filter (where s.because = 'too_sour')::int, count(*) filter (where s.because = 'too_bitter')::int,
           count(*) filter (where s.because = 'too_dark')::int, count(*) filter (where s.because = 'too_light')::int,
           count(*) filter (where s.because = 'tasted_old')::int
    from said s
    where shop = any (app_roastery_ids('staff')) or app_may_count(shop)
    group by s.product_id
    having count(*) >= 5
  $$;
revoke all on function app_taste_totals(uuid) from public;
grant execute on function app_taste_totals(uuid) to eb_app;

-- An accountant, and we while we are let in, need the amounts of our orders and must not see the people. So they get these three lists
-- instead of a right on orders. Which day counts depends on the question: the review and the statement take the day the shop's money was
-- released ('handed_over': given to the customer, first scan of the box, or day 7), the state's form the day it was paid ('paid'). A new
-- bag is no sale to a customer, so it is not on the state's form. In the review it counts as what the shop gets for it: a sale to us at its
-- price, or, after its own mistake, commission that comes back.
create function app_order_day(by_day text, paid timestamptz, released timestamptz, zone text) returns date
  language sql stable
  as $$
    select case by_day when 'paid' then (paid at time zone zone)::date
                       when 'handed_over' then (released at time zone zone)::date end
  $$;
revoke all on function app_order_day(text, timestamptz, timestamptz, text) from public;

-- Counted on the day it was handed over: then only what was in it is sold, and what went back before that day never was. Counted on the day
-- it was paid (the sales tax sheet), everything is there, and each refund has a day of its own.
create function app_order_amounts(shop uuid, since date, until date, by_day text default 'handed_over')
  returns table (order_id uuid, number text, ordered_on date, handed_over_on date, tax_filed_by text,
                 status text, fulfillment text, subtotal_cents integer,
                 shipping_cents integer, tax_cents integer, discount_cents integer, total_cents integer,
                 acquisition text, order_seq text, fee_cents integer, card_fee_cents integer,
                 postage_cents integer, new_bag boolean, taxed_postage_cents integer)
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
           o.new_bag_on is not null, case when o.postage_is_taxed then o.shipping_cents - gone.shipping else 0 end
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
revoke all on function app_order_amounts(uuid, date, date, text) from public;
grant execute on function app_order_amounts(uuid, date, date, text) to eb_app, eb_numbers;

create function app_order_bags(shop uuid, since date, until date, by_day text default 'handed_over')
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
revoke all on function app_order_bags(uuid, date, date, text) from public;
grant execute on function app_order_bags(uuid, date, date, text) to eb_app, eb_numbers;

-- The sale is undone, whichever way the money finds its customer.
create function app_order_refunds(shop uuid, since date, until date, by_day text default 'handed_over')
  returns table (order_id uuid, on_day date, coffee_cents integer, tax_cents integer, tax_filed_by text,
                 fee_back_cents integer, card_fee_back_cents integer, postage_on_shop_cents integer,
                 taxed_postage_cents integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select f.order_id, (f.created_at at time zone r.timezone)::date, f.coffee_cents, f.tax_cents, o.tax_filed_by,
           f.fee_back_cents, f.card_fee_back_cents, f.postage_on_shop_cents,
           -- The tax goes back with the bags, also that on the postage (`refundFor`). So the postage leaves the form in the same parts.
           case when o.postage_is_taxed and o.subtotal_cents > 0
             then round(o.shipping_cents::numeric * f.coffee_cents / o.subtotal_cents)::int else 0 end
    from refund f
    join orders o on o.id = f.order_id
    join roastery r on r.id = o.roastery_id
    left join order_transfer t on t.order_id = o.id
    where o.roastery_id = shop
      and f.undoes_sale
      and app_may_count(shop)
      and (by_day = 'paid' or f.created_at >= t.released_at)
      and (f.created_at at time zone r.timezone)::date between since and until
  $$;
revoke all on function app_order_refunds(uuid, date, date, text) from public;
grant execute on function app_order_refunds(uuid, date, date, text) to eb_app, eb_numbers;

-- History cannot be deleted by our code, and that stays so. Only an order that never counted may go (Web 7.22).
create function remove_test_order(which uuid) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  if not exists (select 1 from orders where checkout_id = which)
     or exists (select 1 from orders where checkout_id = which and not is_test) then
    raise exception 'Only a test order can be removed' using errcode = 'insufficient_privilege';
  end if;
  update support_thread set order_id = null where order_id in (select id from orders where checkout_id = which);
  delete from shipment where order_id in (select id from orders where checkout_id = which);
  delete from order_event where order_id in (select id from orders where checkout_id = which);
  delete from order_choice where order_id in (select id from orders where checkout_id = which);
  delete from message_sent where order_id in (select id from orders where checkout_id = which);
  delete from order_item where order_id in (select id from orders where checkout_id = which);
  delete from orders where checkout_id = which;
  delete from order_access_token where checkout_id = which;
  delete from checkout where id = which;
end $$;
revoke all on function remove_test_order(uuid) from public;
grant execute on function remove_test_order(uuid) to eb_system;

-- How often a shop sends its sales tax form decides when its tax leaves in a payout. The table with the owner's numbers stays closed to us:
-- this answers with one word and nothing else.
create function files_sales_tax_every(shop uuid) returns text
  language sql stable security definer
  set search_path = public, pg_temp
  as $$ select s.sales_tax_every from numbers_setting s where s.roastery_id = shop $$;
revoke all on function files_sales_tax_every(uuid) from public;
grant execute on function files_sales_tax_every(uuid) to eb_system;

-- Who bought here, for "who comes back" (Web 15.7): a person is a fingerprint of the email, the same one that their own list gives, so
-- somebody who buys at both places is one person. The shop reads the name only of people it brought, and only whoever may write to them: no
-- accountant, none of us, and no job.
create function app_order_people(shop uuid, since date)
  returns table (order_id uuid, on_day date, person text, name text, brought_by text, follows boolean)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select o.id, app_order_day('handed_over', null, t.released_at, r.timezone),
           md5(lower(k.email::text) || shop::text),
           case when o.acquisition = 'roastery' and shop = any (app_roastery_ids('manager'))
             then coalesce(o.pickup_name, o.ship_to ->> 'recipient') end,
           o.acquisition,
           exists (select 1 from roastery_follow f where f.roastery_id = shop and f.customer_id = o.customer_id)
    from orders o
    join roastery r on r.id = o.roastery_id
    left join customer k on k.id = o.customer_id
    join order_transfer t on t.order_id = o.id
    where o.roastery_id = shop
      and o.status <> 'draft' and not o.is_test and o.new_bag_on is null
      and t.released_at is not null
      and app_may_count(shop)
      and app_order_day('handed_over', null, t.released_at, r.timezone) >= since
  $$;
revoke all on function app_order_people(uuid, date) from public;
grant execute on function app_order_people(uuid, date) to eb_app, eb_numbers;

-- A calendar program knows only the address. The address leads to the person who asked for it, and everything is read with their rights, so
-- somebody who left the team has an address that leads nowhere.
create function calendar_of(token text) returns table (roastery_id uuid, user_id text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select f.roastery_id, f.user_id from calendar_feed f where f.token_hash = token and f.revoked_at is null
  $$;
revoke all on function calendar_of(text) from public;
grant execute on function calendar_of(text) to eb_app;

-- The list of regulars knows a person by a fingerprint. Only when an owner or a manager writes to one of them does it become an address: of
-- their own customer who allowed it, or of somebody whom they brought here and who follows them.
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
      join customer k on k.id = f.customer_id
      join auth_user u on u.id = k.user_id
      where f.roastery_id = shop and md5(lower(u.email) || shop::text) = person
        and exists (select 1 from orders o where o.roastery_id = shop and o.customer_id = k.id and o.acquisition = 'roastery'
                    and o.status <> 'draft')
    ) x
    where shop = any (app_roastery_ids('manager'))
    limit 1
  $$;
revoke all on function app_regular(uuid, text) from public;
grant execute on function app_regular(uuid, text) to eb_app;

-- A line that a shop wrote to one of its followers, and the address of a calendar with a shop's dates, are closed to our code, and still
-- have to go with the person. The function does not say what was there.
create function forget_in_shops(who text) returns void
  language sql security definer
  set search_path = public, pg_temp
  as $$
    delete from regular_message where user_id = who;
    delete from calendar_feed where user_id = who;
  $$;
revoke all on function forget_in_shops(text) from public;
grant execute on function forget_in_shops(text) to eb_system;

-- What we did in the admin pages is kept for 3 years. Nobody can delete a line of it, not even our own code: this function only lets go of
-- what is older, by the clock of the database.
create function forget_old_log() returns integer
  language sql security definer
  set search_path = public, pg_temp
  as $$
    with gone as (delete from audit_log where created_at < now() - interval '3 years' returning 1)
    select count(*)::int from gone
  $$;
revoke all on function forget_old_log() from public;
grant execute on function forget_old_log() to eb_system;

-- What a shop told us about its own business goes, too, when its time is over (docs/JOBS_AND_MESSAGES.md, part 5). Our own code has no
-- right on these tables, and the job of the numbers may read amounts but no names. So the database does it, and says only how many there
-- were.
create function forget_old_papers(today date, at timestamptz) returns integer
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    papers integer;
    letters integer;
    people integer;
  begin
    -- Receipts, seven years for the tax office.
    with gone as (delete from receipt where keep_until < today returning file_key),
         told as (insert into outbox (kind, payload, available_at)
                  select 'remove_files', jsonb_build_object('keys', file_key), at from gone returning 1)
    select count(*) into papers from told;
    -- What a shop wrote to somebody. The limits of 30 and 90 days count these rows, nothing older.
    delete from regular_message where sent_at < at - interval '24 months';
    get diagnostics letters = row_count;
    -- The customers a shop told us about, once it has left.
    delete from own_customer c using roastery r where r.id = c.roastery_id and r.status = 'offboarded';
    get diagnostics people = row_count;
    return papers + letters + people;
  end
  $$;
revoke all on function forget_old_papers(date, timestamptz) from public;
grant execute on function forget_old_papers(date, timestamptz) to eb_numbers;

-- Two accounts of one person become one. Whatever one of them had comes along: orders, points, regular orders, the team, what it has set
-- for its phones.
create function join_accounts(p_from text, p_to text) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    t text;
  begin
    if p_from = p_to or not exists (select 1 from auth_user where id = p_to) then
      raise exception 'join_accounts needs two accounts';
    end if;
    perform join_customers((select k.id from customer k where k.user_id = p_from), (select k.id from customer k where k.user_id = p_to));
    delete from message_preference f where f.user_id = p_from
      and exists (select 1 from message_preference x where x.user_id = p_to and x.channel = f.channel and x.topic = f.topic);
    delete from roastery_alert f where f.user_id = p_from
      and exists (select 1 from roastery_alert x where x.user_id = p_to and x.roastery_id = f.roastery_id and x.topic = f.topic);
    -- What we told both of them stands there once.
    delete from notice f where f.user_id = p_from
      and exists (select 1 from notice x where x.user_id = p_to and x.key = f.key);
    delete from roastery_member f where f.user_id = p_from
      and exists (select 1 from roastery_member x where x.user_id = p_to and x.roastery_id = f.roastery_id);
    delete from company_member f where f.user_id = p_from
      and exists (select 1 from company_member x where x.user_id = p_to and x.company_id = f.company_id);
    -- The first-order discount was used with both. It stays used.
    update promo_redemption f set user_id = null where f.user_id = p_from and f.given_back_at is null
      and exists (select 1 from promo_redemption x where x.user_id = p_to and x.roastery_id = f.roastery_id
                  and x.given_back_at is null);
    -- The same coffee in both: one goes on. A card lies with the number that its account has at the payment company, and only one
    -- of the two numbers stays. So a regular order that comes along waits until somebody picks a card again.
    update subscription f set status = 'stopped', stopped_because = 'us', stopped_at = now(), paused_because = null,
        paused_until = null
      where f.user_id = p_from and f.status <> 'stopped'
      and exists (select 1 from subscription x where x.user_id = p_to and x.status <> 'stopped'
                  and x.product_variant_id = f.product_variant_id and x.grind = f.grind and x.fulfillment = f.fulfillment);
    if exists (select 1 from stripe_customer where user_id = p_to) then
      update subscription set status = 'paused', paused_because = 'card', paused_until = null
        where user_id = p_from and status = 'active';
    end if;
    update subscription_turn t set status = 'skipped', because = 'card'
      where t.status in ('planned', 'set_aside', 'card_failed')
      and exists (select 1 from subscription s where s.id = t.subscription_id and s.user_id = p_from and s.status <> 'active');
    -- Friends who came through the word that goes belong to the one that stays.
    update invite_use i set code = x.code from invite_code f, invite_code x
      where f.user_id = p_from and x.user_id = p_to and i.code = f.code;
    foreach t in array array['customer_profile', 'taste_profile', 'stripe_customer', 'invite_code', 'on_vacation'] loop
      execute format('delete from %I where user_id = $1 and exists (select 1 from %I where user_id = $2)', t, t)
        using p_from, p_to;
    end loop;
    update saved_address set is_default = false where user_id = p_from
      and exists (select 1 from saved_address where user_id = p_to);

    -- The two of an order follow its checkout by themselves.
    foreach t in array array[
      'account_stop', 'auth_account', 'auth_passkey', 'brew_log', 'calendar_feed', 'checkout', 'company_member',
      'customer_profile', 'device', 'invite_code', 'listing_claim', 'message_preference', 'notice',
      'on_vacation', 'shop_note',
      'points_ledger', 'promo_redemption', 'regular_message', 'roastery_alert', 'roastery_member',
      'saved_address', 'shelf_bag', 'stripe_customer', 'subscription', 'support_thread', 'taste_answer', 'taste_profile'] loop
      execute format('update %I set user_id = $2 where user_id = $1', t) using p_from, p_to;
    end loop;
    update shop_device set acts_for = p_to where acts_for = p_from;
    update order_event set actor_user_id = p_to where actor_user_id = p_from;
    update problem_report set reported_by = p_to where reported_by = p_from;
    update support_message set author_id = p_to where author_id = p_from;
    update support_access set granted_by = p_to where granted_by = p_from;

    delete from auth_session where user_id = p_from;
    delete from email_change where user_id = p_from;
    delete from auth_user where id = p_from;
  end
  $$;
revoke all on function join_accounts(text, text) from public;
grant execute on function join_accounts(text, text) to eb_system;

-- Whose a page is: the shop it belongs to, or one that we typed in and whose owner is looking through it.
create function shop_of_page(page uuid) returns uuid
  language sql stable
  set search_path = public, pg_temp
  as $$
    select coalesce(l.roastery_id,
                    (select p.roastery_id from prepared_shop p
                     where p.listing_id = l.id and p.opened_at is not null and p.finished_at is null))
    from listing l where l.id = page
  $$;
revoke all on function shop_of_page(uuid) from public;
grant execute on function shop_of_page(uuid) to eb_system;

create function fee_plan_on(plan uuid, at timestamptz) returns uuid
  language sql stable
  set search_path = public, pg_temp
  as $$
    select v.id from fee_plan p join fee_plan v on v.family = p.family
    where p.id = plan and coalesce(v.starts_at, '-infinity') <= at
    order by v.starts_at desc nulls last limit 1
  $$;

create function app_wholesale_out(shop uuid, since date, until date)
  returns table (on_day date, order_id uuid, product_id uuid, grams integer, bags integer, cents integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select (o.out_at at time zone r.timezone)::date, o.id, l.product_id, l.grams, l.bags, l.bags * l.price_cents
    from wholesale_order o
    join roastery r on r.id = o.roastery_id
    join wholesale_order_line l on l.order_id = o.id
    where o.roastery_id = shop and o.status = 'out' and app_may_count(shop)
      and (o.out_at at time zone r.timezone)::date between since and until
    union all
    -- What was taken off later: less money, and no bag comes back.
    select (k.given_at at time zone r.timezone)::date, k.order_id, null, null, 0, -k.coffee_cents
    from wholesale_credit k
    join roastery r on r.id = k.roastery_id
    where k.roastery_id = shop and app_may_count(shop)
      and (k.given_at at time zone r.timezone)::date between since and until
  $$;
revoke all on function app_wholesale_out(uuid, date, date) from public;
grant execute on function app_wholesale_out(uuid, date, date) to eb_app, eb_numbers;

-- What we take, and what a card or a transfer costs.
create function app_wholesale_fees(shop uuid, since date, until date)
  returns table (on_day date, cents bigint)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select x.on_day, sum(x.cents) from (
      select (o.out_at at time zone r.timezone)::date as on_day, o.fee_cents as cents
      from wholesale_order o join roastery r on r.id = o.roastery_id
      where o.roastery_id = shop and o.status = 'out'
      union all
      select (k.given_at at time zone r.timezone)::date, -k.fee_cents
      from wholesale_credit k join roastery r on r.id = k.roastery_id
      where k.roastery_id = shop
      union all
      select (b.paid_at at time zone r.timezone)::date, p.card_fee_cents
      from wholesale_bill_part p join wholesale_bill b on b.id = p.bill_id join roastery r on r.id = p.roastery_id
      where p.roastery_id = shop and b.status = 'paid'
    ) x
    where app_may_count(shop) and x.on_day between since and until and x.cents <> 0
    group by 1
  $$;
revoke all on function app_wholesale_fees(uuid, date, date) from public;
grant execute on function app_wholesale_fees(uuid, date, date) to eb_app, eb_numbers;

-- Who bought how much, for the sales tax: with tax on it or for resale, and who sends that tax to the state.
create function app_wholesale_months(shop uuid)
  returns table (month text, company text, account_id uuid, certificate_from date, taxed boolean, we_file boolean, cents bigint)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select x.month, c.name, a.id, a.certificate_from, x.taxed, x.we_file, sum(x.cents)
    from (
      select to_char(o.out_at at time zone r.timezone, 'YYYY-MM') as month, o.account_id, o.tax_bps > 0 as taxed,
             o.tax_filed_by = 'eightblocks' and h.pays = 'here' as we_file, o.coffee_cents as cents
      from wholesale_order o join roastery r on r.id = o.roastery_id join wholesale_account h on h.id = o.account_id
      where o.roastery_id = shop and o.status = 'out' and o.coffee_cents > 0
      union all
      select to_char(k.given_at at time zone r.timezone, 'YYYY-MM'), o.account_id, o.tax_bps > 0,
             o.tax_filed_by = 'eightblocks' and h.pays = 'here', -k.coffee_cents
      from wholesale_credit k join wholesale_order o on o.id = k.order_id
      join roastery r on r.id = k.roastery_id join wholesale_account h on h.id = o.account_id
      where k.roastery_id = shop
    ) x
    join wholesale_account a on a.id = x.account_id
    join company c on c.id = a.company_id
    where app_may_count(shop)
    group by 1, 2, 3, 4, 5, 6
  $$;
revoke all on function app_wholesale_months(uuid) from public;
grant execute on function app_wholesale_months(uuid) to eb_app, eb_numbers;

-- Money that is still to come. Of a bill of ours it is the part of this roaster, less what we take. The tax on it travels alone.
create function app_wholesale_bills(shop uuid)
  returns table (number text, company text, due_on date, ours boolean, cents integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select b.number, c.name, b.due_on, b.roastery_id is null,
           (sum(x.coffee) + case when b.roastery_id is null then -sum(x.fee) else sum(x.tax) end)::int
    from (
      select o.bill_id, o.coffee_cents as coffee, o.tax_cents as tax, o.fee_cents as fee
      from wholesale_order o where o.roastery_id = shop and o.bill_id is not null
      union all
      select k.bill_id, -k.coffee_cents, -k.tax_cents, -k.fee_cents
      from wholesale_credit k where k.roastery_id = shop and k.bill_id is not null
    ) x
    join wholesale_bill b on b.id = x.bill_id
    join company c on c.id = b.company_id
    where b.status in ('open', 'due', 'on_its_way') and app_may_count(shop)
    group by b.id, b.number, c.name, b.due_on, b.roastery_id
  $$;
revoke all on function app_wholesale_bills(uuid) from public;
grant execute on function app_wholesale_bills(uuid) to eb_app, eb_numbers;

-- The signature of the present owner, for the present time here. No row: they still have to sign.
create function signature_that_counts(p_roastery uuid) returns setof roastery_agreement
  language sql stable
  set search_path = public, pg_temp
  as $$
    select g.* from roastery_agreement g join roastery r on r.id = g.roastery_id
    where g.roastery_id = p_roastery
      and g.signed_at >= coalesce(r.left_at, '-infinity')
      and g.signed_at >= coalesce(r.owner_since, '-infinity')
    order by g.signed_at desc limit 1
  $$;

-- Staff see what comes and what is there, and never what it costs. So these two answer without a price.
create function app_green_on_its_way(shop uuid)
  returns table (id uuid, lot_id uuid, name text, pounds numeric, bag_lb numeric, ordered_on date, expected_on date, from_whom text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select g.id, l.id, l.name, g.pounds, l.bag_lb, g.ordered_on, g.expected_on, s.name
    from green_purchase g join green_lot l on l.id = g.green_lot_id left join supplier s on s.id = l.supplier_id
    where g.roastery_id = shop and g.arrived_on is null and shop = any (app_roastery_ids('staff'))
    order by g.expected_on nulls last, l.name
  $$;
revoke all on function app_green_on_its_way(uuid) from public;
grant execute on function app_green_on_its_way(uuid) to eb_app;

-- "It is here." `purchase` null: nobody has ordered it here. Then it takes the last price of this coffee until somebody types the real one.
-- Returns null when it had arrived already.
create function app_green_is_here(shop uuid, purchase uuid, lot uuid, new_name text, how_much numeric, on_day date, said_by text, said_at timestamptz)
  returns table (purchase_id uuid, lot_name text)
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    its_lot uuid := lot;
    its_id  uuid;
  begin
    if not shop = any (app_roastery_ids('staff')) then
      raise exception 'not theirs' using errcode = '42501';
    end if;
    if purchase is not null then
      update green_purchase set arrived_on = on_day, pounds = how_much, arrived_said_by = said_by, needs_price = true
        where id = purchase and roastery_id = shop and arrived_on is null returning id, green_lot_id into its_id, its_lot;
      return query select its_id, l.name from green_lot l where l.id = its_lot and its_id is not null;
      return;
    end if;
    if its_lot is null then
      insert into green_lot (roastery_id, name, created_at) values (shop, new_name, said_at) returning id into its_lot;
    elsif not exists (select 1 from green_lot where id = its_lot and roastery_id = shop) then
      return;
    end if;
    insert into green_purchase (roastery_id, green_lot_id, pounds, cents_per_lb, arrived_on, added_by, created_at, arrived_said_by, needs_price)
    values (shop, its_lot, how_much,
            coalesce((select cents_per_lb from green_purchase where green_lot_id = its_lot and cents_per_lb > 0
                      order by coalesce(arrived_on, ordered_on) desc, created_at desc limit 1), 0),
            on_day, said_by, said_at, said_by, true)
    returning id into its_id;
    return query select its_id, l.name from green_lot l where l.id = its_lot;
  end
  $$;
revoke all on function app_green_is_here(uuid, uuid, uuid, text, numeric, date, text, timestamptz) from public;
grant execute on function app_green_is_here(uuid, uuid, uuid, text, numeric, date, text, timestamptz) to eb_app;

create function app_green_we_have(shop uuid) returns table (id uuid, name text, bag_lb numeric)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select l.id, l.name, l.bag_lb from green_lot l
    where l.roastery_id = shop and l.closed_on is null and shop = any (app_roastery_ids('staff')) order by l.name
  $$;
revoke all on function app_green_we_have(uuid) from public;
grant execute on function app_green_we_have(uuid) to eb_app;

create function app_green_arrived_on(shop uuid, on_day date) returns table (lot_id uuid, name text, pounds numeric, said_by text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select l.id, l.name, g.pounds, coalesce(g.arrived_said_by, g.added_by)
    from green_purchase g join green_lot l on l.id = g.green_lot_id
    where g.roastery_id = shop and g.arrived_on = on_day and shop = any (app_roastery_ids('staff')) order by g.created_at
  $$;
revoke all on function app_green_arrived_on(uuid, date) from public;
grant execute on function app_green_arrived_on(uuid, date) to eb_app;

-- "The week so far": an order that was cancelled before anybody had it was never in the sum, so its money does not come off either.
create function app_sold_until(shop uuid, on_day date, here timestamptz, own timestamptz) returns table (place text, cents bigint)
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
revoke all on function app_sold_until(uuid, date, timestamptz, timestamptz) from public;
grant execute on function app_sold_until(uuid, date, timestamptz, timestamptz) to eb_app;

-- Accounts are made by whoever signs in. The made-up customers never do, and the two people who try our apps need theirs before their first
-- visit.
create function person_for_trying(mail text, called text, made_at timestamptz) returns text
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  its text;
begin
  select id into its from auth_user where email = mail;
  if its is null then
    its := gen_random_uuid()::text;
    insert into auth_user (id, email, name, email_verified, created_at, updated_at) values (its, mail, called, true, made_at, made_at);
  end if;
  return its;
end $$;
revoke all on function person_for_trying(text, text, timestamptz) from public;
grant execute on function person_for_trying(text, text, timestamptz) to eb_system;

-- Every night the orders of the day before go, with whatever somebody has tried on them.
create function clear_sample_orders(shop uuid) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  these uuid[];
  carts uuid[];
begin
  select array_agg(id), array_agg(distinct checkout_id) into these, carts from orders where roastery_id = shop and is_sample;
  if these is null then
    return;
  end if;
  update support_thread set order_id = null where order_id = any (these);
  delete from shelf_bag where order_item_id in (select id from order_item where order_id = any (these));
  delete from batch_stop_order where order_id = any (these);
  delete from shipment where order_id = any (these);
  delete from order_choice where order_id = any (these);
  delete from order_event where order_id = any (these);
  delete from message_sent where order_id = any (these);
  delete from orders where id = any (these);
  delete from checkout where id = any (carts) and not exists (select 1 from orders o where o.checkout_id = checkout.id);
end $$;
revoke all on function clear_sample_orders(uuid) from public;
grant execute on function clear_sample_orders(uuid) to eb_system;

-- ---------------------------------------------------------------------------
-- The rows that a new database begins with
-- Rates, limits and taxes are rows, so they change without a new version of the code.
-- ---------------------------------------------------------------------------

insert into market (slug, name, status, timezone, center_lat, center_lng, shipping_regions, center_city, center_postal_code, center_region)
values ('chicago', 'Chicagoland', 'planned', 'America/Chicago', 41.8781, -87.6298, '{IL}', 'Chicago', '60604', 'IL');

insert into license_hint (market_id, place, paper, sort_order)
select m.id, x.place, x.paper, x.sort_order
from market m, (values
  ('Chicago', 'Retail Food Establishment, 2 years', 1),
  ('Evanston', 'Food Establishment, to Dec 31', 2),
  ('DuPage County', 'County permit, to Nov 30', 3),
  ('Kane, Will', 'County permit, to Dec 31', 4),
  ('McHenry County', 'Health permit, to Apr 30', 5)) x (place, paper, sort_order)
where m.slug = 'chicago';

insert into fee_plan (code, family, name) values
  ('standard', 'standard', 'Standard'),
  ('partner', 'partner', 'Early partner'),
  ('friend_trial', 'friend_trial', 'Trial, free');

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

insert into promo_rule (code, kind, amount_cents, requires_platform_first_order, cap_to_platform_fee)
values ('FIRST_AT_ROASTERY_3', 'first_order_at_roastery', 300, true, true);

-- 1 point for each dollar, 50 points for a dollar, and 150 for a friend who buys.
insert into points_policy (for_a_friend) values (150);

insert into account (code, name, kind) values
  ('stripe_clearing', 'Stripe clearing', 'asset'),
  ('our_bank', 'Our bank account', 'asset'),
  ('roastery_payable', 'Owed to roasteries', 'liability'),
  ('sales_tax_payable', 'Sales tax collected', 'liability'),
  ('sales_tax_for_shops', 'Sales tax set aside for shops', 'liability'),
  ('points_liability', 'Unredeemed points', 'liability'),
  ('postage_payable', 'Postage, until the label is bought', 'liability'),
  -- A refund that came back because the card is closed. The money is theirs until it is paid another way.
  ('owed_to_customers', 'Refunds that found no card', 'liability'),
  ('commission_revenue', 'Commission', 'revenue'),
  ('carrier_claims', 'Paid back by the carrier for lost boxes', 'revenue'),
  ('processing_fees', 'Card processing fees', 'expense'),
  ('refund_expense', 'Refunds absorbed', 'expense'),
  ('promo_expense', 'Platform-funded discounts', 'expense'),
  ('postage_difference', 'What labels cost more, or less, than was paid', 'expense'),
  ('dispute_costs', 'Bank disputes: fees and lost cases', 'expense');

insert into sales_tax_rule (region, valid_from, due_day, monthly_above_cents, quarterly_above_cents, on_time_discount_bps, on_time_cap_cents,
  marketplace_from_cents, source_url, checked_on, form_name, site_name, site_url, resale_form, form_lines)
values ('IL', '2026-01-01', 20, 20000, 5000, 175, 100000, 10000000,
  'https://tax.illinois.gov/forms/sales/salesandusetax/st-1-instructions.html', '2026-12-23', 'Form ST-1', 'MyTax Illinois',
  'https://mytax.illinois.gov/_/', 'Form CRT-61',
  '{"tookIn":"1","comesOff":"2","taxed":"3","general":"4a","generalTax":"4b","groceries":"5c","groceriesTax":"5d","discount":"10","toPay":"25"}');

insert into sales_tax_rate (region, town, kind, rate_bps, valid_from, source_url, checked_on, note) values
  ('IL', 'Chicago', 'groceries', 150, '2026-08-01', 'https://tax.illinois.gov/research/publications/bulletins/fy-2026-34.html', '2026-12-23', null),
  ('IL', 'Chicago', 'general', 1050, '2026-08-01', 'https://tax.illinois.gov/research/publications/bulletins/fy-2026-34.html', '2026-12-23',
   'Chicago’s restaurant tax on drinks and food, 0.5%, goes on a form of the city and is not in here.');

insert into tax_form_rule (region, from_year, above_cents, payments, source, checked_on) values
  ('US', 2025, 2000000, 201, 'https://www.irs.gov/instructions/i1099k', '2026-12-25'),
  ('IL', 2020,  100000,   4, 'https://www.ilga.gov/legislation/ilcs/documents/003500050K703A.htm', '2026-12-25');

-- No mail on these days (https://about.usps.com/newsroom/events/). A holiday on a Sunday moves to the Monday after it. One on
-- a Saturday stays there, and the Friday before is a day like any other. Checked on 2026-12-25.
insert into carrier_holiday (on_date, name) values
  ('2027-01-01', 'New Year''s Day'), ('2027-01-18', 'Martin Luther King Jr. Day'), ('2027-02-15', 'Presidents'' Day'),
  ('2027-05-31', 'Memorial Day'), ('2027-06-19', 'Juneteenth'), ('2027-07-05', 'Independence Day'),
  ('2027-09-06', 'Labor Day'), ('2027-10-11', 'Columbus Day'), ('2027-11-11', 'Veterans Day'),
  ('2027-11-25', 'Thanksgiving'), ('2027-12-25', 'Christmas');

-- For a bad day (Web 10.22).
insert into switch (key, enabled, value) values
  ('take_orders', true, null), ('take_payments', true, null), ('send_payouts', true, null), ('send_messages', true, null),
  ('first_order_discount', true, null), ('text_messages', false, null), ('banner', false, null),
  ('min_app_version', true, '1.0'), ('min_roaster_app_version', true, '1.0');

-- The answers we start with (Web 10.26). Everybody of us can change them there, and add others.
-- A word in braces is filled in from the order somebody writes about. `packages/words/src/ours.ts` holds the list.
insert into saved_answer (about, body) values
  ('Where is my order?',
   E'Hi {name}, thanks for asking.\n\n{coffee} from {shop} {ready}. The page of order {order} always shows where it is, with the tracking link once it is on its way.\n\nShould it be three days late, you choose: your money back, or new bags.'),
  ('They could not find my bag',
   E'Hi {name}, I am sorry. That should not happen.\n\nIf you are still at the counter, open order {order} and tap “Something is wrong”, then “They could not find my bag”. {shop} sees it on its screen at once and answers within minutes. If it does not turn up, you choose a new bag or your money back.'),
  ('The wrong grind',
   E'Hi {name}, sorry about that.\n\nOpen order {order}, tap “Something is wrong” and choose “The wrong grind”. You pick a new bag or your money back, and it is decided at once. You can keep the first bag.'),
  ('It tastes burnt or stale',
   E'Hi {name}, sorry to hear that. No bag should taste like that.\n\nCoffee needs a few days of rest after its roast, and the page of order {order} shows from when yours is at its best. If it still tastes burnt or old by then, tap “Something is wrong” there. You get a new bag or your money back.'),
  ('I do not like it',
   E'Hi {name}, thank you for telling us.\n\nOpen order {order}, tap “Something is wrong” and choose “I do not like how it tastes”. We first give you one tip, because a small change of the grind often helps. If it does not, you get the money for the bag back, once.'),
  ('Can I still cancel?',
   E'Hi {name}, yes, until the order-by time that stands on order {order}. There is a button for it, and the money goes back at once.\n\nAfter that time {shop} is roasting it for you. Then a friend can pick it up with your code, or you have it shipped.'),
  ('I was charged twice',
   E'Hi {name}, I looked at order {order}. You paid once.\n\nWhen a card is checked, some banks show the same amount a second time for a few days, as a hold. Nobody takes that money, and it goes away by itself. If it is still there after 7 days, write to me here and I ask the bank with you.'),
  ('A roastery asks about its payout',
   E'Hi {name}, you find it under “Payouts”. Open the statement of that Friday: it lists every order with what the customer paid, our commission, and what went to your bank.\n\nIf one line does not make sense, send me its number and I explain it.');
