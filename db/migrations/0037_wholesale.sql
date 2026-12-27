-- 0037_wholesale.sql
-- Businesses that buy 5 lb bags (Web 13.4 to 13.14, docs/WHOLESALE.md). A company has an account at each roaster it buys from.
-- Every order belongs to one roaster and one roast. Bills collect what went out.

-- ---------------------------------------------------------------------------
-- 1. What it costs. One place for each number (proposed)
-- ---------------------------------------------------------------------------
alter table market
  -- Of the coffee, for an account that found the roaster here: in its first months, and after them. One that the roaster
  -- brought costs nothing.
  add column wholesale_first_bps     integer not null default 1000 check (wholesale_first_bps between 0 and 10000),
  add column wholesale_later_bps     integer not null default 500 check (wholesale_later_bps between 0 and 10000),
  add column wholesale_first_months  integer not null default 12 check (wholesale_first_months between 0 and 60),
  -- A bank transfer through the payment company, paid by the roaster like the fee of a card.
  add column bank_rate_bps           integer not null default 80 check (bank_rate_bps between 0 and 10000),
  add column bank_max_cents          integer not null default 500 check (bank_max_cents >= 0);
grant select (wholesale_first_bps, wholesale_later_bps, wholesale_first_months, bank_rate_bps, bank_max_cents)
  on market to eb_app;

-- ---------------------------------------------------------------------------
-- 2. Who buys
-- ---------------------------------------------------------------------------
create table company (
  id                   uuid primary key default gen_random_uuid(),
  market_id            uuid not null references market (id),
  slug                 text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name                 text not null check (char_length(name) between 1 and 100),
  kind                 text not null check (kind in ('office', 'cafe', 'shop', 'restaurant')),
  drinkers             integer check (drinkers between 1 and 5000),
  -- A café sells the coffee on, by the cup or by the bag. An office drinks it, so its price has sales tax on it.
  sells_it_on          boolean not null,
  street               text not null check (char_length(street) between 1 and 200),
  unit                 text check (char_length(unit) <= 100),
  city                 text not null check (char_length(city) between 1 and 100),
  region               text not null,
  postal_code          text not null,
  lat                  double precision,
  lng                  double precision,
  deliver_note         text check (char_length(deliver_note) <= 300),
  -- Everything about orders and bills goes here.
  email                citext not null,
  phone                text,
  grind                text not null default 'whole_bean',
  -- The form with which a state believes that somebody sells the coffee on. Each roaster looks at it itself.
  certificate_key      text,
  certificate_sent_at  timestamptz,
  created_at           timestamptz not null,
  constraint a_certificate_has_a_day check ((certificate_key is null) = (certificate_sent_at is null)),
  constraint a_place_is_whole check ((lat is null) = (lng is null))
);
create index company_market_idx on company (market_id);

create table company_member (
  company_id  uuid not null references company (id) on delete cascade,
  user_id     text not null references auth_user (id) on delete cascade,
  joined_at   timestamptz not null,
  primary key (company_id, user_id)
);
create index company_member_user_idx on company_member (user_id);

-- A colleague, or a café that a roaster has typed in. The link in the email carries our signature and the id.
create table company_invite (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references company (id) on delete cascade,
  email        citext not null,
  from_shop    uuid references roastery (id) on delete cascade,
  invited_by   text not null,
  made_at      timestamptz not null,
  accepted_at  timestamptz
);
create unique index company_invite_open_idx on company_invite (company_id, email) where accepted_at is null;

-- ---------------------------------------------------------------------------
-- 3. What a roaster offers
-- ---------------------------------------------------------------------------
create table wholesale_shop (
  roastery_id     uuid primary key references roastery (id) on delete cascade,
  -- Companies that find it here may ask. False: only those that it brings.
  takes_new       boolean not null,
  delivers_miles  integer check (delivers_miles between 1 and 50),
  ships           boolean not null,
  pickup          boolean not null,
  samples         boolean not null,
  -- For accounts that pay the roaster and not us. It stands on the bill.
  how_to_pay      text check (char_length(how_to_pay) <= 500),
  -- What they said yes to. Later numbers count for later accounts, after another yes.
  first_bps       integer not null check (first_bps between 0 and 10000),
  later_bps       integer not null check (later_bps between 0 and 10000),
  first_months    integer not null check (first_months between 0 and 60),
  agreed_by       text not null,
  agreed_at       timestamptz not null,
  updated_at      timestamptz not null,
  constraint coffee_gets_there_somehow check (delivers_miles is not null or ships or pickup)
);

create table wholesale_account (
  id                uuid primary key default gen_random_uuid(),
  roastery_id       uuid not null references roastery (id),
  company_id        uuid not null references company (id),
  status            text not null check (status in ('asked', 'open', 'declined', 'closed')),
  brought_by        text not null check (brought_by in ('roastery', 'eightblocks')),
  -- here: one bill a month from us, for all roasters together. month and delivery: a bill of the roaster, paid to the roaster.
  pays              text not null check (pays in ('here', 'month', 'delivery')),
  pay_days          integer check (pay_days between 1 and 90),
  first_bps         integer not null check (first_bps between 0 and 10000),
  later_bps         integer not null check (later_bps between 0 and 10000),
  first_until       date,
  -- The day on the certificate that this roaster holds. The file is the one it looked at. Without a file it lies on paper there.
  certificate_from  date,
  certificate_key   text,
  -- Only the roaster reads it.
  note              text check (char_length(note) <= 1000),
  asked_words       text check (char_length(asked_words) <= 500),
  asked_at          timestamptz not null,
  opened_at         timestamptz,
  ended_at          timestamptz,
  unique (roastery_id, company_id),
  constraint days_belong_to_a_delivery check ((pays = 'delivery') = (pay_days is not null)),
  constraint ours_pay_here check (brought_by = 'roastery' or pays = 'here'),
  constraint open_has_a_day check (status <> 'open' or opened_at is not null)
);
create index wholesale_account_company_idx on wholesale_account (company_id);

-- The price list. One bag has five pounds. A blend that only one account gets has no list price.
create table wholesale_coffee (
  id               uuid primary key default gen_random_uuid(),
  roastery_id      uuid not null references roastery (id) on delete cascade,
  -- Null: a blend that nobody can buy in the shop. It is roasted on every roast day.
  product_id       uuid references product (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 100),
  price_cents      integer check (price_cents > 0),
  only_account_id  uuid references wholesale_account (id) on delete cascade,
  sort_order       integer not null default 0,
  created_at       timestamptz not null,
  -- Off the list. Orders and bills still name it.
  removed_at       timestamptz,
  constraint a_list_price_or_one_account check ((only_account_id is null) = (price_cents is not null))
);
create index wholesale_coffee_shop_idx on wholesale_coffee (roastery_id);
create unique index wholesale_coffee_once_idx on wholesale_coffee (roastery_id, product_id)
  where removed_at is null and product_id is not null and only_account_id is null;

create table wholesale_own_price (
  account_id   uuid not null references wholesale_account (id) on delete cascade,
  coffee_id    uuid not null references wholesale_coffee (id) on delete cascade,
  roastery_id  uuid not null references roastery (id) on delete cascade,
  price_cents  integer not null check (price_cents > 0),
  primary key (account_id, coffee_id)
);

-- ---------------------------------------------------------------------------
-- 4. Orders
-- ---------------------------------------------------------------------------
create table wholesale_regular (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references wholesale_account (id),
  roastery_id      uuid not null references roastery (id),
  company_id       uuid not null references company (id),
  every_weeks      smallint not null check (every_weeks in (1, 2, 4)),
  -- A day of its rhythm. Every other one is so many weeks before or after it.
  anchor_on        date not null,
  status           text not null default 'active' check (status in ('active', 'paused', 'stopped')),
  paused_until     date,
  created_at       timestamptz not null,
  stopped_at       timestamptz,
  constraint only_a_pause_has_a_day check (paused_until is null or status = 'paused'),
  constraint stopped_has_a_time check ((status = 'stopped') = (stopped_at is not null))
);
create index wholesale_regular_company_idx on wholesale_regular (company_id) where status <> 'stopped';
create index wholesale_regular_shop_idx on wholesale_regular (roastery_id) where status <> 'stopped';

create table wholesale_regular_line (
  regular_id  uuid not null references wholesale_regular (id) on delete cascade,
  coffee_id   uuid not null references wholesale_coffee (id),
  bags        integer not null check (bags between 1 and 200),
  primary key (regular_id, coffee_id)
);

create sequence wholesale_order_number start 1001;
create sequence wholesale_bill_number start 101;

create table wholesale_bill (
  id            uuid primary key default gen_random_uuid(),
  number        text not null unique default 'W-' || nextval('wholesale_bill_number'),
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
  constraint issued_when_it_is_whole check (status = 'open' or issued_on is not null),
  constraint paid_is_whole check ((status = 'paid') = (paid_at is not null and paid_with is not null)),
  constraint ours_is_monthly check (roastery_id is not null or month is not null)
);
create unique index wholesale_bill_collects_idx on wholesale_bill
  (company_id, coalesce(roastery_id, '00000000-0000-0000-0000-000000000000'::uuid), month) where status = 'open';
create index wholesale_bill_company_idx on wholesale_bill (company_id, created_at desc);
create index wholesale_bill_due_idx on wholesale_bill (due_on) where status in ('open', 'due');

create table wholesale_order (
  id             uuid primary key default gen_random_uuid(),
  number         text not null unique default 'B-' || nextval('wholesale_order_number'),
  account_id     uuid not null references wholesale_account (id),
  roastery_id    uuid not null references roastery (id),
  company_id     uuid not null references company (id),
  kind           text not null check (kind in ('order', 'regular', 'event', 'sample')),
  -- asked: the roaster has not said yes. out: it left the shop, so it stands on a bill.
  status         text not null check (status in ('asked', 'placed', 'out', 'cancelled', 'declined')),
  regular_id     uuid references wholesale_regular (id),
  planned_on     date,
  roast_id       uuid references roast (id) on delete set null,
  roast_on       date,
  -- Until then the company can change it: orders for its roast close.
  open_until     timestamptz,
  gets_there     text not null check (gets_there in ('delivery', 'shipping', 'pickup')),
  goes_out_on    date,
  grind          text not null,
  ship_to        jsonb not null,
  event_on       date,
  people         integer check (people between 1 and 20000),
  words          text check (char_length(words) <= 1000),
  coffee_cents   integer not null check (coffee_cents >= 0),
  tax_bps        integer not null check (tax_bps between 0 and 10000),
  tax_cents      integer not null check (tax_cents >= 0),
  tax_filed_by   text not null check (tax_filed_by in ('roastery', 'eightblocks')),
  -- Our commission on this one, frozen with it.
  fee_bps        integer not null check (fee_bps between 0 and 10000),
  fee_cents      integer not null default 0 check (fee_cents >= 0),
  -- Null: typed by the roaster after a call or a text.
  placed_by      text,
  placed_at      timestamptz,
  told_at        timestamptz,
  out_at         timestamptz,
  tracking       text check (char_length(tracking) <= 60),
  ended_at       timestamptz,
  ended_by       text check (ended_by in ('company', 'roastery', 'clock')),
  because        text check (char_length(because) <= 500),
  bill_id        uuid references wholesale_bill (id),
  created_at     timestamptz not null,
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
-- One turn of a regular order at a time waits for its day.
create unique index wholesale_order_turn_idx on wholesale_order (regular_id) where status = 'placed' and regular_id is not null;
create unique index wholesale_order_planned_idx on wholesale_order (regular_id, planned_on) where regular_id is not null;

create table wholesale_order_line (
  id           bigint generated always as identity primary key,
  order_id     uuid not null references wholesale_order (id) on delete cascade,
  coffee_id    uuid not null references wholesale_coffee (id),
  product_id   uuid references product (id) on delete set null,
  name         text not null,
  bags         integer not null check (bags between 1 and 200),
  grams        integer not null check (grams > 0),
  price_cents  integer not null check (price_cents >= 0),
  unique (order_id, coffee_id)
);
create index wholesale_order_line_coffee_idx on wholesale_order_line (coffee_id);

-- Something was wrong with a delivery. It comes off its bill, or off the next one if that is paid.
create table wholesale_credit (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references wholesale_order (id),
  roastery_id   uuid not null references roastery (id),
  company_id    uuid not null references company (id),
  coffee_cents  integer not null check (coffee_cents > 0),
  tax_cents     integer not null check (tax_cents >= 0),
  fee_cents     integer not null default 0 check (fee_cents >= 0),
  because       text not null check (char_length(because) between 1 and 300),
  bill_id       uuid references wholesale_bill (id),
  given_by      text not null,
  given_at      timestamptz not null
);
create index wholesale_credit_order_idx on wholesale_credit (order_id);
create index wholesale_credit_waits_idx on wholesale_credit (company_id, roastery_id) where bill_id is null;

-- What each roaster got of a bill that was paid here. Frozen with the payment.
create table wholesale_bill_part (
  bill_id         uuid not null references wholesale_bill (id),
  roastery_id     uuid not null references roastery (id),
  coffee_cents    integer not null check (coffee_cents >= 0),
  tax_cents       integer not null check (tax_cents >= 0),
  fee_cents       integer not null check (fee_cents >= 0),
  card_fee_cents  integer not null check (card_fee_cents >= 0),
  primary key (bill_id, roastery_id)
);
create index wholesale_bill_part_shop_idx on wholesale_bill_part (roastery_id);

-- ---------------------------------------------------------------------------
-- 5. Who may look. Everything is written by the server, which checks first
-- ---------------------------------------------------------------------------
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

do $$
declare t text;
begin
  foreach t in array array['company', 'company_member', 'company_invite', 'wholesale_shop', 'wholesale_account',
    'wholesale_coffee', 'wholesale_own_price', 'wholesale_regular', 'wholesale_regular_line', 'wholesale_order',
    'wholesale_order_line', 'wholesale_bill', 'wholesale_bill_part', 'wholesale_credit'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_system', t);
    execute format('create policy system_all on %I for all to eb_system using (true) with check (true)', t);
  end loop;
end $$;
grant usage on sequence wholesale_order_number, wholesale_bill_number to eb_system;

-- The company itself, and the roasters it has an account with.
grant select on company to eb_app;
create policy members_read on company for select to eb_app using (id = any (app_company_ids()));
create policy their_roasters_read on company for select to eb_app
  using (exists (select 1 from wholesale_account a
                 where a.company_id = company.id and a.roastery_id = any (app_roastery_ids('staff'))));
grant select on company_member to eb_app;
create policy members_read on company_member for select to eb_app using (company_id = any (app_company_ids()));
grant select (id, company_id, email, from_shop, made_at, accepted_at) on company_invite to eb_app;
create policy members_read on company_invite for select to eb_app using (company_id = any (app_company_ids()));

grant select on wholesale_shop to eb_app;
create policy team_reads on wholesale_shop for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
grant select on wholesale_coffee to eb_app;
create policy team_reads on wholesale_coffee for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
grant select on wholesale_own_price to eb_app;
create policy team_reads on wholesale_own_price for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));

-- What a roaster writes about an account, and what we take, is nothing for the company.
grant select (id, roastery_id, company_id, status, pays, pay_days, asked_words, asked_at, opened_at, ended_at, certificate_from)
  on wholesale_account to eb_app;
create policy team_reads on wholesale_account for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
create policy members_read on wholesale_account for select to eb_app using (company_id = any (app_company_ids()));

grant select on wholesale_regular to eb_app;
create policy team_reads on wholesale_regular for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
create policy members_read on wholesale_regular for select to eb_app using (company_id = any (app_company_ids()));
grant select on wholesale_regular_line to eb_app;
create policy with_its_order on wholesale_regular_line for select to eb_app
  using (exists (select 1 from wholesale_regular r where r.id = regular_id));

grant select (id, number, account_id, roastery_id, company_id, kind, status, regular_id, planned_on, roast_id, roast_on, open_until,
    gets_there, goes_out_on, grind, ship_to, event_on, people, words, coffee_cents, tax_bps, tax_cents, tax_filed_by, placed_by,
    placed_at, told_at, out_at, tracking, ended_at, ended_by, because, bill_id, created_at)
  on wholesale_order to eb_app;
create policy team_reads on wholesale_order for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
create policy members_read on wholesale_order for select to eb_app using (company_id = any (app_company_ids()));
grant select on wholesale_order_line to eb_app;
create policy with_its_order on wholesale_order_line for select to eb_app
  using (exists (select 1 from wholesale_order o where o.id = order_id));
grant select (id, order_id, roastery_id, company_id, coffee_cents, tax_cents, because, bill_id, given_at) on wholesale_credit to eb_app;
create policy team_reads on wholesale_credit for select to eb_app using (roastery_id = any (app_roastery_ids('staff')));
create policy members_read on wholesale_credit for select to eb_app using (company_id = any (app_company_ids()));

-- A bill for several roasters is for the company. Each roaster hears its own part from the server.
grant select on wholesale_bill to eb_app;
create policy members_read on wholesale_bill for select to eb_app using (company_id = any (app_company_ids()));
create policy team_reads on wholesale_bill for select to eb_app using (roastery_id = any (app_roastery_ids('numbers')));

-- ---------------------------------------------------------------------------
-- 6. The owner's numbers: what went out, on the day it went out (docs/NUMBERS.md)
-- ---------------------------------------------------------------------------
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
-- What we take, and what a card or a transfer costs.
create function app_wholesale_fees(shop uuid, since date, until date)
  returns table (on_day date, cents integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select x.on_day, sum(x.cents)::int from (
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
-- Who bought how much, for the sales tax: with tax on it or for resale, and who sends that tax to the state.
create function app_wholesale_months(shop uuid)
  returns table (month text, company text, account_id uuid, certificate_from date, taxed boolean, we_file boolean, cents integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select x.month, c.name, a.id, a.certificate_from, x.taxed, x.we_file, sum(x.cents)::int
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
revoke all on function app_wholesale_out(uuid, date, date), app_wholesale_fees(uuid, date, date), app_wholesale_months(uuid),
                       app_wholesale_bills(uuid) from public;
grant execute on function app_wholesale_out(uuid, date, date), app_wholesale_fees(uuid, date, date), app_wholesale_months(uuid),
                          app_wholesale_bills(uuid) to eb_app, eb_numbers;

-- ---------------------------------------------------------------------------
-- 7. What was there before
-- ---------------------------------------------------------------------------
alter table upload drop constraint upload_kind_check;
alter table upload add constraint upload_kind_check
  check (kind in ('problem', 'evidence', 'coffee', 'shop', 'license', 'receipt', 'certificate'));

-- Two accounts become one (0034). Now with the companies that somebody orders for.
create or replace function join_accounts(p_from text, p_to text) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    t text;
  begin
    if p_from = p_to or not exists (select 1 from auth_user where id = p_to) then
      raise exception 'join_accounts needs two accounts';
    end if;
    delete from roastery_follow f where f.user_id = p_from
      and exists (select 1 from roastery_follow x where x.user_id = p_to and x.roastery_id = f.roastery_id);
    delete from customer_roastery_link f where f.user_id = p_from
      and exists (select 1 from customer_roastery_link x where x.user_id = p_to and x.roastery_id = f.roastery_id);
    delete from message_preference f where f.user_id = p_from
      and exists (select 1 from message_preference x where x.user_id = p_to and x.channel = f.channel and x.topic = f.topic);
    delete from roastery_alert f where f.user_id = p_from
      and exists (select 1 from roastery_alert x where x.user_id = p_to and x.roastery_id = f.roastery_id and x.topic = f.topic);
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
    foreach t in array array['customer_profile', 'taste_profile', 'stripe_customer', 'invite_code'] loop
      execute format('delete from %I where user_id = $1 and exists (select 1 from %I where user_id = $2)', t, t)
        using p_from, p_to;
    end loop;
    update saved_address set is_default = false where user_id = p_from
      and exists (select 1 from saved_address where user_id = p_to);

    -- orders.user_id follows its checkout by itself.
    foreach t in array array[
      'account_stop', 'auth_account', 'auth_passkey', 'brew_log', 'calendar_feed', 'checkout', 'company_member',
      'customer_profile', 'customer_roastery_link', 'device', 'invite_code', 'listing_claim', 'message_preference', 'points_ledger',
      'promo_redemption', 'regular_message', 'roastery_alert', 'roastery_follow', 'roastery_member', 'saved_address',
      'shelf_bag', 'stripe_customer', 'subscription', 'support_thread', 'taste_answer', 'taste_profile'] loop
      execute format('update %I set user_id = $2 where user_id = $1', t) using p_from, p_to;
    end loop;
    update order_event set actor_user_id = p_to where actor_user_id = p_from;
    update problem_report set reported_by = p_to where reported_by = p_from;
    update support_message set author_id = p_to where author_id = p_from;
    update support_access set granted_by = p_to where granted_by = p_from;

    delete from auth_session where user_id = p_from;
    delete from email_change where user_id = p_from;
    delete from auth_user where id = p_from;
  end
  $$;

-- The short address of a shop can never be "business" either.
alter table roastery drop constraint roastery_link_name_is_free;
alter table roastery add constraint roastery_link_name_is_free check (link_name not in (
      'about', 'account', 'admin', 'api', 'app', 'bag', 'blog', 'business', 'calendar', 'careers', 'cart', 'checkout',
      'cities', 'city', 'claim', 'claims', 'coffee', 'coffees', 'contact', 'events', 'faq', 'files', 'gift',
      'gifts', 'guide', 'guides', 'hello', 'help', 'eightblocks', 'hi', 'home', 'image', 'images', 'jobs', 'join',
      'learn', 'legal', 'login', 'mail', 'map', 'market', 'markets', 'new', 'news', 'offers', 'office',
      'order', 'orders', 'out', 'partners', 'pay', 'picture', 'pictures', 'points', 'prepared', 'press',
      'privacy', 'quiz', 'receipt', 'refunds', 'rewards', 'roast', 'roaster', 'roasters', 'roasts', 'robots',
      'search', 'security', 'settings', 'shipping', 'shop', 'signin', 'signup', 'sitemap', 'start', 'static',
      'status', 'stop', 'stopped', 'stories', 'subscribe', 'support', 'taste', 'team', 'terms', 'test',
      'today', 'track', 'welcome', 'wholesale', 'www'));
