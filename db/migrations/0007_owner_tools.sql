-- 0007_owner_tools.sql
-- What a roastery owner claims, fills in and changes: the page, the coffees, the roast days, the
-- team. Page numbers (Web 8.2) are those of the design. docs/OWNERS.md tells the same story in words.
--
-- Two promises on those pages are kept by the database itself, not only by the screens:
--   * staff can mark a coffee sold out or add ready bags, but never change a price;
--   * for seven days after a claim, a new name, address or phone number waits for our look.

-- ---------------------------------------------------------------------------
-- 1. Who may do what on a team (Web 9.4, 9.7, 6.22)
-- ---------------------------------------------------------------------------
-- owner       everything, payouts too. A roastery always has at least one.
-- manager     what an owner may do, except the team and leaving.
-- staff       today, the roast plan, orders, ready bags, sold out. No prices, no money.
-- accountant  reads numbers, costs, receipts and tax. No customers, changes nothing.

alter table roastery_member drop constraint roastery_member_role_check;
alter table roastery_member
  add constraint roastery_member_role_check check (role in ('owner', 'manager', 'staff', 'accountant')),
  -- Both are for staff, and both are off until an owner switches them on.
  add column sees_review        boolean not null default false,
  add column answers_customers  boolean not null default false;

alter table staff_invite drop constraint staff_invite_role_check;
alter table staff_invite
  add constraint staff_invite_role_check check (role in ('owner', 'manager', 'staff', 'accountant'));

-- "Let Mike look at my numbers until tonight" (Web 18.6). Without a row that is still running,
-- nobody at Eight Blocks can open a roastery's numbers. An owner gives it and can take it back.
-- The page says "until tonight", so more than a day is refused here.
create table support_access (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  granted_by   text not null,
  granted_at   timestamptz not null default now(),
  until_at     timestamptz not null,
  revoked_at   timestamptz,
  check (until_at > granted_at and until_at <= granted_at + interval '1 day')
);
create index support_access_live_idx on support_access (roastery_id, until_at) where revoked_at is null;

-- 'staff' used to mean everybody on the team. An accountant is on the team and must not see
-- customers, so each level now names its roles.
create or replace function app_roastery_ids(min_role text) returns uuid[]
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
              when 'staff'   then m.role in ('owner', 'manager', 'staff')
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
    ) x
  $$;

create function roastery_keeps_an_owner() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  if exists (select 1 from roastery r where r.id = old.roastery_id)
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

create table ownership_transfer (       -- "Hand over the roastery", Web 9.7
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  from_user     text not null,
  to_email      citext not null,
  token_hash    text not null unique,
  expires_at    timestamptz not null,
  accepted_at   timestamptz,
  cancelled_at  timestamptz,
  created_at    timestamptz not null default now()
);

-- Which messages each person wants (Web 9.4 and 18.9). One row for each switch that was touched.
create table roastery_alert (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  user_id      text not null,
  topic        text not null check (topic in (
                 'new_order_each', 'new_orders_daily', 'browser_sound', 'pickup_waiting', 'problem',
                 'monday_review', 'order_green', 'bank_low', 'batch_loss', 'tax_date', 'regular_quiet', 'green_price', 'season_dates')),
  enabled      boolean not null,
  updated_at   timestamptz not null default now(),
  primary key (roastery_id, user_id, topic)
);

-- "Tell me when" and "Would you want that?" (Web 8.22 and 18.6): how many roasteries ask for a thing.
create table feature_interest (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  feature      text not null check (feature in ('shopify', 'square', 'bank', 'sell_goods')),
  asked_by     text not null,
  note         text check (char_length(note) <= 500),
  created_at   timestamptz not null default now(),
  primary key (roastery_id, feature)
);

-- ---------------------------------------------------------------------------
-- 2. Claiming a page (Web 6.3 to 6.24, 5.54 to 5.56, 10.23)
-- ---------------------------------------------------------------------------

-- page_only: somebody owns the page, and nothing is sold here yet. The numbers already work.
alter table roastery drop constraint roastery_status_check;
alter table roastery
  add constraint roastery_status_check
    check (status in ('page_only', 'onboarding', 'active', 'paused', 'offboarded')),
  add column claimed_at  timestamptz,
  add column claimed_by  text,
  -- The shop's account at the state's tax office (Web 6.6). While the shop files the sales tax on orders
  -- from here, it cannot open without one. Not granted to eb_app: only our side reads it.
  add column tax_account text,
  add constraint roastery_page_only_sells_nothing check (status <> 'page_only' or not accepts_orders),
  -- accepts_orders is the owner's switch. This one is ours, and the owner cannot turn it back.
  add column held_because text check (held_because in (
    'license_ran_out', 'agreement_missing', 'details_unconfirmed', 'bank_missing', 'us')),
  add column takes_orders boolean not null
    generated always as (status = 'active' and accepts_orders and held_because is null) stored;

-- eightblocks.market/bluedoor: the short address on counter cards, bags and Instagram (Web 8.9). Whoever comes
-- through it is the shop's own customer. linkNameFor() makes it once, when the page gets an owner. After that
-- it stays, also when the shop changes its name: it is printed. The words that are ours: OUR_PATHS in
-- packages/core/src/directory/link-name.ts. A test compares the two lists.
alter table roastery
  add column link_name text unique
    constraint roastery_link_name_is_short check (link_name ~ '^[a-z0-9]{3,30}$'),
  add constraint roastery_link_name_is_free check (link_name not in (
      'about', 'account', 'admin', 'api', 'app', 'bag', 'blog', 'careers', 'cart', 'checkout', 'cities',
      'city', 'claim', 'claims', 'coffee', 'coffees', 'contact', 'events', 'faq', 'gift', 'gifts', 'guide',
      'guides', 'hello', 'help', 'eightblocks', 'home', 'image', 'images', 'jobs', 'join', 'learn', 'legal',
      'login', 'mail', 'map', 'market', 'markets', 'new', 'news', 'offers', 'office', 'order', 'orders', 'out',
      'partners', 'pay', 'points', 'press', 'privacy', 'quiz', 'receipt', 'refunds', 'rewards', 'roast',
      'roaster', 'roasters', 'roasts', 'search', 'security', 'settings', 'shipping', 'shop', 'signin',
      'signup', 'start', 'static', 'status', 'stop', 'stories', 'subscribe', 'support', 'taste', 'team',
      'terms', 'test', 'today', 'track', 'welcome', 'wholesale', 'www'));
create function link_name_stays() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
begin
  if tg_op = 'UPDATE' and old.link_name is not null and new.link_name is distinct from old.link_name then
    raise exception 'link_name_stays: % is printed on cards and bags', old.link_name using errcode = 'check_violation';
  end if;
  if exists (select 1 from market m where m.slug = new.link_name) then
    raise exception 'link_name_stays: % is a city of ours', new.link_name using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger link_name_stays before insert or update of link_name on roastery
  for each row execute function link_name_stays();
-- The other way round: a city that opens later cannot take an address that hangs on a counter somewhere.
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

-- A shop opens on the plan it signed, or on a cheaper one (Web 6.7, 10.8). The clock job that opens it writes the
-- plan in the same transaction. If somebody forgets it, the shop would pay 25% where the page said 20%.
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
      where a.roastery_id = new.id and a.starts_at <= now() and (a.ends_at is null or a.ends_at > now())
      order by a.starts_at desc limit 1),
    (select p.id from fee_plan p where p.code = 'standard')) into plan_now;
  if fee_is_dearer(plan_now, signed_plan) then
    raise exception 'This shop signed a cheaper fee plan' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger opens_on_signed_plan before update of status on roastery
  for each row when (old.status in ('page_only', 'onboarding') and new.status = 'active')
  execute function opens_on_signed_plan();

-- Facts everybody can see live on the listing, for pages with and without an owner. The two that
-- 0005 put on the roastery move here, so there is one place to change them.
alter table listing
  add column phone      text,             -- we also call it to check a claim
  add column instagram  text;
alter table roastery drop column phone, drop column instagram;

alter table market
  add column claim_owner_days      integer not null default 3 check (claim_owner_days between 1 and 14),
  add column claim_protected_days  integer not null default 7 check (claim_protected_days between 0 and 60),
  -- Days after the first order in which a shop can sell without a bank (Web 6.8).
  add column bank_days             integer not null default 14 check (bank_days between 0 and 60);

alter table listing_claim drop constraint listing_claim_method_check;
alter table listing_claim drop constraint listing_claim_status_check;
alter table listing_claim
  add constraint listing_claim_method_check check (method in (
    'email_code', 'phone_code', 'email_link', 'in_person', 'website_word', 'instagram', 'license')),
  add constraint listing_claim_status_check check (status in (
    'pending', 'waiting_owner', 'approved', 'rejected', 'expired')),
  add column says        text not null default 'owner' check (says in ('owner', 'works_there')),
  add column word        text,            -- what we look for on their website
  add column call_at     timestamptz,     -- "Call me Friday at 9:00, when you open"
  add column settled_by  text;            -- 'rule', or who looked

-- The table was readable as a whole, and with it the hash of a six-digit code. Somebody could
-- have tried all the codes on their own computer. Now the owner of a claim sees only its state.
revoke select on listing_claim from eb_app;
grant select (id, listing_id, user_id, status, method, says, word, call_at, code_expires_at, code_tries,
              disputes_owner, decided_note, created_at, decided_at) on listing_claim to eb_app;
grant insert (says) on listing_claim to eb_app;

-- Somebody wants into a page that already has an owner. The owner always hears about it first.
create table access_request (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  claim_id      uuid unique references listing_claim (id) on delete cascade,
  person_name   text not null,
  email         citext not null,
  says          text not null check (says in ('owner', 'works_there')),
  note          text check (char_length(note) <= 500),
  created_at    timestamptz not null default now(),
  answer_by     timestamptz not null,
  answer        text check (answer in ('staff', 'owner', 'unknown_person')),
  answered_by   text,
  answered_at   timestamptz,
  check ((answer is null) = (answered_at is null))
);
create index access_request_open_idx on access_request (roastery_id) where answer is null;

-- A new name, address or phone. In the first days after a claim it waits for our look (Web 6.18, 5.72).
-- Later it shows at once, and for a shop that sells we check it within ten days (15 U.S.C. 45f).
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
  check ((status = 'waiting') = (decided_at is null))
);
create unique index page_change_waiting_idx on page_change (listing_id, field) where status = 'waiting';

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
    on conflict (listing_id, field) where status = 'waiting'
      do update set new_value = excluded.new_value, asked_by = excluded.asked_by;
  end if;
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

-- Two people can claim the same page in the same second. The first one has it, and the second cannot
-- take it over. We can set a page back to "nobody" and start again.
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

-- "Something on this page is wrong" (Web 6.23). Anybody can say so.
create table listing_report (
  id           uuid primary key default gen_random_uuid(),
  listing_id   uuid not null references listing (id) on delete cascade,
  kind         text not null check (kind in (
                 'facts', 'closed_for_good', 'does_not_roast', 'old_price', 'remove_my_page')),
  body         text check (char_length(body) <= 1000),
  email        citext,
  created_at   timestamptz not null default now(),
  handled_at   timestamptz,
  outcome      text
);
create index listing_report_open_idx on listing_report (created_at) where handled_at is null;

-- We visited, typed everything as a draft, and sent one button (Web 6.20 and 10.23).
create table prepared_shop (
  roastery_id  uuid primary key references roastery (id) on delete cascade,
  prepared_by  text not null,
  visited_on   date not null,
  sent_to      citext,
  token_hash   text unique,
  message      text,
  sent_at      timestamptz,
  opened_at    timestamptz,
  checked      jsonb not null default '{}',   -- {"page":"right","coffees":"changed",...}
  finished_at  timestamptz,
  created_at   timestamptz not null default now(),
  check (sent_at is null or (sent_to is not null and token_hash is not null))
);

-- "Send it to us and open" (Web 6.9, 6.21, 10.8). We look once. On the chosen day a clock job opens the
-- shop, if we said yes and the license and the agreement are there.
create table opening_check (
  id            uuid primary key default gen_random_uuid(),
  roastery_id   uuid not null references roastery (id) on delete cascade,
  sent_by       text not null,
  sent_at       timestamptz not null default now(),
  opens_at      timestamptz not null,
  answer        text check (answer in ('yes', 'change')),
  what_to_change text check (char_length(what_to_change) <= 1000),
  answered_by   text,
  answered_at   timestamptz,
  check ((answer is null) = (answered_at is null)),
  check (answer is distinct from 'change' or what_to_change is not null),
  check (opens_at > sent_at)
);
create unique index opening_check_waiting_idx on opening_check (roastery_id) where answer is null;

-- "Is this still right?" Once a year, in January, before the tax forms are made (Web 5.80, 9.9). The law asks
-- it of marketplaces for sellers with 200 sales and $5,000 a year (15 U.S.C. 45f). We ask every shop that
-- takes orders. Ten days, a second letter, ten more days, then new orders wait (mayTakeOrders).
create table details_check (
  roastery_id     uuid not null references roastery (id) on delete cascade,
  year            smallint not null check (year between 2027 and 2100),
  asked_at        timestamptz not null default now(),
  asked_again_at  timestamptz check (asked_again_at > asked_at),
  answered_at     timestamptz,
  answered_by     text,
  changed         text[] not null default '{}' check (
                    changed <@ array['name', 'address', 'phone', 'email', 'tax_number', 'bank', 'license']),
  primary key (roastery_id, year),
  check ((answered_at is null) = (answered_by is null))
);

-- When we wrote, called or came by (Web 10.11, 10.12). So nobody gets the same email twice.
create table listing_contact (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid not null references listing (id) on delete cascade,
  how         text not null check (how in ('email', 'call', 'visit', 'instagram')),
  on_date     date not null,
  note        text check (char_length(note) <= 1000),
  by_whom     text not null,
  created_at  timestamptz not null default now()
);
create index listing_contact_idx on listing_contact (listing_id, on_date desc);

-- "Scans this month" (Web 8.9). Every roastery has a listing, also when it sells here.
alter table listing_event drop constraint listing_event_kind_check;
alter table listing_event add constraint listing_event_kind_check check (kind in (
  'view', 'outbound_click', 'notify_request', 'claim_started', 'nearby_roastery_click', 'directions_click',
  'qr_scan', 'link_open'));

alter table waitlist drop constraint waitlist_kind_check;
alter table waitlist add constraint waitlist_kind_check check (kind in (
  'product_back', 'roastery_back', 'area_opens', 'region_ships', 'search_match', 'home_roaster'));
alter table waitlist drop constraint waitlist_check2;
alter table waitlist add constraint waitlist_has_words check (
  kind in ('product_back', 'roastery_back', 'home_roaster') or query is not null);

-- Who brought a customer to a shop: its code by the register, its own link, a list of its customers'
-- emails (Web 8.9), or we. The first contact counts, so a list never takes over somebody we brought.
alter table customer_roastery_link drop constraint customer_roastery_link_source_check;
alter table customer_roastery_link add constraint customer_roastery_link_source_check check (source in (
  'roastery_qr', 'roastery_link', 'roastery_list', 'platform'));

-- ---------------------------------------------------------------------------
-- 3. The coffee (Web 8.1, 8.2, 8.11 to 8.17, 8.21)
-- ---------------------------------------------------------------------------

-- A set is two or three coffees from one roast day for one price. Mugs and filters are not
-- products: they are shown, and sold at the shop's own counter (table counter_item).
alter table product drop constraint product_kind_check;
alter table product
  add constraint product_kind_check check (kind in ('coffee', 'set')),
  add constraint product_roast_level_check check (roast_level in ('light', 'medium', 'dark')),
  add column is_decaf             boolean not null default false,
  add column is_organic           boolean not null default false,
  add column organic_paper_id     uuid references roastery_license (id),
  add column is_flavored          boolean not null default false,
  add column ingredients          text,
  add column allergens            text,
  add column harvest              text,
  -- Days after the roast between which it tastes best.
  add column best_from_day        smallint check (best_from_day between 0 and 60),
  add column best_until_day       smallint check (best_until_day between 1 and 120),
  add column max_bags_per_roast   integer check (max_bags_per_roast > 0),
  add column on_sale_from         date,
  add column on_sale_until        date,
  add column last_changed_by      text,
  drop column brew_guide,
  add constraint product_best_days check (best_until_day is null or best_from_day is null or best_until_day > best_from_day),
  add constraint product_sale_dates check (on_sale_until is null or on_sale_from is null or on_sale_until >= on_sale_from),
  -- Something added to the beans has to be listed. That is the law, not our taste.
  add constraint product_flavored_lists_ingredients check (
    status <> 'published' or not is_flavored or coalesce(trim(ingredients), '') <> ''),
  add constraint product_organic_has_paper check (
    status <> 'published' or not is_organic or organic_paper_id is not null);

alter table roastery_license drop constraint roastery_license_kind_check;
-- Around Chicago a license ends for everybody on the same day, and the new paper comes weeks later. The receipt
-- of the renewal carries the old one 30 days further (licenseOf). Its date is the end of the license it renews.
alter table roastery_license add constraint roastery_license_kind_check
  check (kind in ('retail_food', 'wholesale_food', 'renewal_receipt', 'organic'));
alter table roastery_license add constraint roastery_license_receipt_names_the_end
  check (kind <> 'renewal_receipt' or valid_until is not null);

-- The grind is chosen for each bag of an order (0005). A size only says which ones it offers.
alter table product_variant
  drop column grind,
  add column grinds      text[] not null default '{whole_bean}'
    check (grinds <> '{}' and grinds <@ '{whole_bean,drip,espresso,french_press}'::text[]),
  add column sort_order  integer not null default 0;

-- Which roast days a coffee is part of. No coffee is ever sold without a date.
create table product_roast_day (
  product_id         uuid not null references product (id) on delete cascade,
  roast_schedule_id  uuid not null references roast_schedule (id) on delete cascade,
  primary key (product_id, roast_schedule_id)
);
create index product_roast_day_schedule_idx on product_roast_day (roast_schedule_id);

create table brew_recipe (              -- Web 8.15. The app turns the steps into a timer.
  product_id  uuid not null references product (id) on delete cascade,
  method      text not null check (method in ('v60', 'chemex', 'french_press', 'aeropress', 'espresso', 'drip', 'cold_brew')),
  coffee_g    numeric(5,1) not null check (coffee_g > 0),
  water_g     integer not null check (water_g > 0),
  water_c     smallint check (water_c between 1 and 100),
  grind       text check (grind in ('fine', 'medium_fine', 'medium', 'coarse')),
  steps       jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),  -- [{at_s, pour_to_g, text}]
  updated_at  timestamptz not null default now(),
  primary key (product_id, method)
);

create table product_set_item (         -- Web 8.21
  set_id      uuid not null references product (id) on delete cascade,
  product_id  uuid not null references product (id),
  grams       integer not null check (grams > 0),
  sort_order  integer not null default 0,
  primary key (set_id, product_id),
  check (set_id <> product_id)
);

create table counter_item (             -- Web 8.22: shown here, paid at the counter
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  name         text not null,
  price_cents  integer not null check (price_cents > 0),
  is_from      boolean not null default false,       -- "from $10"
  photo_key    text,
  shown        boolean not null default true,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);
create index counter_item_roastery_idx on counter_item (roastery_id);

alter table product_photo
  add column source              text not null default 'roastery' check (source in ('roastery', 'our_visit', 'import')),
  add column status              text not null default 'ready' check (status in ('ready', 'turned_away')),
  add column turned_away_reason  text check (turned_away_reason in ('text_in_picture', 'not_yours', 'too_small', 'not_coffee')),
  add constraint product_photo_says_why check ((status = 'turned_away') = (turned_away_reason is not null));

create function remember_who_changed() returns trigger
  language plpgsql
  as $$
begin
  new.updated_at := now();
  new.last_changed_by := coalesce(nullif(current_setting('app.user_id', true), ''), 'system');
  return new;
end $$;
create trigger remember_who_changed before update on product
  for each row execute function remember_who_changed();

-- The first day on sale. Followers hear of a new coffee the morning after it, once.
alter table product add column published_at timestamptz;
create function remember_when_published() returns trigger
  language plpgsql
  as $$
begin
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;
create trigger remember_when_published before insert or update of status on product
  for each row execute function remember_when_published();

-- Every price change by itself, so an owner can later ask "what happened after I raised it?".
create table price_change (
  id                  bigint generated always as identity primary key,
  product_variant_id  uuid not null references product_variant (id) on delete cascade,
  roastery_id         uuid not null references roastery (id) on delete cascade,
  old_cents           integer not null,
  new_cents           integer not null,
  changed_by          text,
  changed_at          timestamptz not null default now()
);
create index price_change_roastery_idx on price_change (roastery_id, changed_at desc);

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

-- ---------------------------------------------------------------------------
-- 4. Bringing coffees in, and keeping up with their own store (Web 8.4, 8.5, 8.20, 8.23, 8.24)
-- ---------------------------------------------------------------------------

alter table import_job drop constraint import_job_source_check;
alter table import_job
  add constraint import_job_source_check check (source in (
    'shopify_feed', 'shopify', 'square', 'squarespace', 'wix', 'woocommerce', 'csv', 'label_photo')),
  add column kind      text not null default 'catalog' check (kind in ('catalog', 'sales', 'roast_log')),
  add column file_key  text,
  add column unclear   jsonb not null default '[]';  -- lines a person has to look at

alter table product drop constraint product_import_source_check;
alter table product add constraint product_import_source_check check (import_source in (
  'shopify_feed', 'shopify', 'square', 'squarespace', 'wix', 'woocommerce', 'csv', 'label_photo'));

-- "We remember this for next time": which column is the price, and that "lg" means 2 lb.
create table import_memory (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  kind         text not null check (kind in ('catalog', 'sales', 'roast_log')),
  source       text not null,
  columns      jsonb not null default '{}',
  names        jsonb not null default '{}',
  updated_at   timestamptz not null default now(),
  primary key (roastery_id, kind, source)
);

create table store_link (               -- their own store, looked at once a night
  roastery_id          uuid primary key references roastery (id) on delete cascade,
  kind                 text not null default 'shopify_feed' check (kind in ('shopify_feed')),
  url                  text not null,
  looks_every_night    boolean not null default true,
  take_price_up_to_cents integer check (take_price_up_to_cents > 0),  -- null: always ask
  last_looked_at       timestamptz,
  last_error           text,
  created_at           timestamptz not null default now()
);

create table store_change (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  product_id   uuid references product (id) on delete cascade,   -- null for a coffee we do not have
  import_ref   text not null,
  kind         text not null check (kind in ('price', 'sold_out', 'back', 'new_coffee', 'gone')),
  here         jsonb,
  there        jsonb not null,
  status       text not null default 'waiting' check (status in ('waiting', 'taken', 'not_now', 'outdated')),
  decided_by   text,                      -- 'rule' when a small price change was taken by itself
  decided_at   timestamptz,
  found_at     timestamptz not null default now(),
  check ((status = 'waiting') = (decided_at is null))
);
create unique index store_change_waiting_idx on store_change (roastery_id, import_ref, kind) where status = 'waiting';

-- ---------------------------------------------------------------------------
-- 5. Roast days (Web 8.6, 8.18, 8.19, 8.25)
-- ---------------------------------------------------------------------------

alter table roast_schedule
  add column every_weeks             smallint not null default 1 check (every_weeks in (1, 2)),
  add column first_on                date,      -- fixes which weeks, when it is every other week
  add column boxes_leave_days_after  smallint not null default 1 check (boxes_leave_days_after between 0 and 6),
  add column boxes_leave_local       time,
  add constraint roast_schedule_other_week check (every_weeks = 1 or first_on is not null);

alter table roast
  add column roast_schedule_id  uuid references roast_schedule (id) on delete set null,
  -- When the boxes of this roast leave the shop. "Did it leave?" and the arrival days count from here.
  add column boxes_leave_at     timestamptz,
  add column is_extra           boolean not null default false,
  add column move_reason        text check (move_reason in ('repair', 'illness', 'green_late', 'other')),
  add column move_note          text check (char_length(move_note) <= 500),
  add constraint roast_moved_says_why check (moved_from is null or move_reason is not null);

grant select (boxes_leave_at) on roast to eb_app;

create table roast_product (            -- what an extra roast is for; the others follow product_roast_day
  roast_id    uuid not null references roast (id) on delete cascade,
  product_id  uuid not null references product (id) on delete cascade,
  primary key (roast_id, product_id)
);

create table roaster_machine (          -- four numbers, once
  roastery_id        uuid primary key references roastery (id) on delete cascade,
  name               text,
  largest_batch_lb   numeric(6,1) not null check (largest_batch_lb > 0),
  smallest_batch_lb  numeric(6,1) not null check (smallest_batch_lb > 0),
  batches_an_hour    numeric(3,1) not null default 2 check (batches_an_hour > 0),
  batches_a_day      smallint not null default 10 check (batches_a_day > 0),
  updated_at         timestamptz not null default now(),
  check (smallest_batch_lb <= largest_batch_lb)
);

-- ---------------------------------------------------------------------------
-- 6. Staff may mark a coffee, not change it
-- ---------------------------------------------------------------------------
-- Column rights belong to a database role, and staff and owners share one. So a trigger looks at
-- what changed. It covers every way in: the screens, the app, an import, a mistake in our code.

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
create trigger staff_only_marks_stock before update on product_variant
  for each row when (current_user = 'eb_app') execute function staff_only_marks_stock();

drop policy team_all on product;
create policy team_read on product for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_insert on product for insert to eb_app
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy team_update on product for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_delete on product for delete to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

drop policy team_all on product_variant;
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

drop policy team_write on product_photo;
create policy manager_write on product_photo for all to eb_app
  using (exists (select 1 from product p where p.id = product_id
                 and p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))
  with check (exists (select 1 from product p where p.id = product_id
                 and p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));
-- A photo we turned away is for the shop to replace, not for customers to see.
drop policy public_read on product_photo;
create policy public_read on product_photo for select to eb_app
  using (status = 'ready' and exists (select 1 from product p where p.id = product_id));

-- ---------------------------------------------------------------------------
-- 7. Security
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array[
    'support_access','ownership_transfer','roastery_alert','feature_interest','access_request','page_change',
    'listing_report','prepared_shop','opening_check','details_check','listing_contact','product_roast_day','brew_recipe','product_set_item','counter_item',
    'price_change','import_memory','store_link','store_change','roast_product','roaster_machine']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_system', t);
    execute format('create policy system_all on %I for all to eb_system using (true) with check (true)', t);
  end loop;
end $$;

-- A price that was asked stays on record. And we cannot let ourselves into somebody's numbers.
revoke update, delete on price_change from eb_system;
revoke insert, update, delete on support_access from eb_system;

-- An owner answers once a year, with their own name on it. The answer stays.
grant select, update (answered_at, answered_by, changed) on details_check to eb_app;
create policy manager_read on details_check for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy owner_answers on details_check for update to eb_app
  using (answered_at is null and roastery_id = any ((select app_roastery_ids('owner'))::uuid[]))
  with check (answered_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- A claimed page is public before it sells anything.
drop policy public_read on roastery;
create policy public_read on roastery for select to eb_app
  using (status in ('page_only', 'active', 'paused') or id = any ((select app_roastery_ids('member'))::uuid[]));
grant select (claimed_at, takes_orders, link_name) on roastery to eb_app;
-- Everybody sees whether a shop takes orders. Only its team reads why we stopped them.
create function app_held_because(shop uuid) returns text
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select r.held_because from roastery r where r.id = shop and shop = any (app_roastery_ids('member'))
  $$;
revoke all on function app_held_because(uuid) from public;
grant execute on function app_held_because(uuid) to eb_app;
grant select (phone, instagram), update (phone, instagram) on listing to eb_app;

-- Coffees of a page that does not sell are not shown, even if somebody published them.
drop policy public_read on product;
create policy public_read on product for select to eb_app
  using (status = 'published'
         and exists (select 1 from roastery r where r.id = roastery_id and r.status in ('active', 'paused')));

grant select on support_access to eb_app;
grant insert (roastery_id, granted_by, until_at), update (revoked_at) on support_access to eb_app;
create policy owner_read on support_access for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
create policy owner_gives on support_access for insert to eb_app
  with check (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]) and granted_by = (select app_user_id()));
create policy owner_takes_back on support_access for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- Answers go through the server, because letting somebody in also writes to both people.
grant select on access_request to eb_app;
create policy owner_read on access_request for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
grant select (id, roastery_id, to_email, expires_at, accepted_at, cancelled_at, created_at) on ownership_transfer to eb_app;
create policy owner_read on ownership_transfer for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- An owner or manager asks us to open the shop and reads our answer. Only we write the answer.
grant select (id, roastery_id, sent_by, sent_at, opens_at, answer, what_to_change, answered_at) on opening_check to eb_app;
grant insert (roastery_id, sent_by, opens_at) on opening_check to eb_app;
create policy manager_read on opening_check for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_ask on opening_check for insert to eb_app
  with check (sent_by = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

grant select, insert, update, delete on roastery_alert to eb_app;
create policy own_all on roastery_alert for all to eb_app
  using (user_id = (select app_user_id()))
  with check (user_id = (select app_user_id()) and roastery_id = any ((select app_roastery_ids('member'))::uuid[]));

grant select, insert, delete on feature_interest to eb_app;
create policy manager_all on feature_interest for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]) and asked_by = (select app_user_id()));

grant select on page_change to eb_app;
grant insert (listing_id, field, old_value, new_value, asked_by) on page_change to eb_app;
create policy manager_read on page_change for select to eb_app
  using (exists (select 1 from listing l where l.id = listing_id
                 and l.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));
create policy manager_ask on page_change for insert to eb_app
  with check (asked_by = (select app_user_id())
              and exists (select 1 from listing l where l.id = listing_id
                          and l.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));

grant insert (listing_id, kind, body, email) on listing_report to eb_app;
create policy anyone_insert on listing_report for insert to eb_app
  with check (exists (select 1 from listing l where l.id = listing_id));

grant select (roastery_id, visited_on, message, sent_at, opened_at, checked, finished_at) on prepared_shop to eb_app;
create policy owner_read on prepared_shop for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- Facts about a coffee are as public as the coffee, and a manager edits them.
do $$
declare t text;
begin
  foreach t in array array['product_roast_day','brew_recipe'] loop
    execute format('grant select, insert, update, delete on %I to eb_app', t);
    execute format('create policy public_read on %I for select to eb_app
      using (exists (select 1 from product p where p.id = product_id))', t);
    execute format('create policy manager_write on %I for all to eb_app
      using (exists (select 1 from product p where p.id = product_id
                     and p.roastery_id = any ((select app_roastery_ids(''manager''))::uuid[])))
      with check (exists (select 1 from product p where p.id = product_id
                     and p.roastery_id = any ((select app_roastery_ids(''manager''))::uuid[])))', t);
  end loop;
end $$;

grant select, insert, update, delete on product_set_item to eb_app;
create policy public_read on product_set_item for select to eb_app
  using (exists (select 1 from product p where p.id = set_id));
create policy manager_write on product_set_item for all to eb_app
  using (exists (select 1 from product p where p.id = set_id
                 and p.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))
  -- Both the set and the coffee in it belong to the same shop.
  with check (exists (select 1 from product s join product c on c.roastery_id = s.roastery_id
                      where s.id = set_id and c.id = product_id
                        and s.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));

grant select, insert, update, delete on counter_item to eb_app;
create policy public_read on counter_item for select to eb_app
  using (shown and exists (select 1 from roastery r where r.id = roastery_id));
create policy manager_write on counter_item for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

grant select on price_change to eb_app;
create policy numbers_read on price_change for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('numbers'))::uuid[]));

grant select, insert, update, delete on import_memory, store_link to eb_app;
create policy manager_all on import_memory for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_all on store_link for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
grant select on store_change to eb_app;
create policy manager_read on store_change for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
grant insert (kind, file_key) on import_job to eb_app;

grant select on roast_product to eb_app;
create policy public_read on roast_product for select to eb_app
  using (exists (select 1 from roast r where r.id = roast_id));
-- Customers see that a roast moved and what the shop wrote about it, not that it is our "extra".
grant select (roast_schedule_id, is_extra, move_note) on roast to eb_app;

grant select, insert, update on roaster_machine to eb_app;
create policy team_read on roaster_machine for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_insert on roaster_machine for insert to eb_app
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy manager_update on roaster_machine for update to eb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
