-- 0029_our_rules.sql
-- The rules that we set ourselves: fees, the agreement, the discount, cities, taxes and switches (Web 10.13 to 10.17, 10.22).

-- ---- Fees ------------------------------------------------------------------------------------------------------
-- The rates of a plan that a shop has never change (0005). A new rate is a new row with a first day, and it carries on the
-- name of the one before: "standard" stays "standard". Whoever has a plan pays the version that counts on the day of the order.
alter table fee_plan add column family text;
update fee_plan set family = code;
alter table fee_plan alter column family set not null;
alter table fee_plan add column starts_at timestamptz;   -- empty: it was there from the beginning
alter table fee_plan add column told_at timestamptz;     -- our letter to every shop on it
alter table fee_plan add column added_by text;
create unique index fee_plan_first_idx on fee_plan (family) where starts_at is null;
create unique index fee_plan_version_idx on fee_plan (family, starts_at);

create function fee_plan_on(plan uuid, at timestamptz) returns uuid
  language sql stable
  set search_path = public, pg_temp
  as $$
    select v.id from fee_plan p join fee_plan v on v.family = p.family
    where p.id = plan and coalesce(v.starts_at, '-infinity') <= at
    order by v.starts_at desc nulls last limit 1
  $$;

create or replace function fees_rise_with_notice() returns trigger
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

-- The same for a new version of a plan. Checked at the end of the transaction, when its rates are there.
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

create or replace function fee_rule_stays() returns trigger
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

-- Under the same name every change had its letter. Under another name it is another plan.
create or replace function opens_on_signed_plan() returns trigger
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

-- ---- The first-order discount -----------------------------------------------------------------------------------
-- What somebody was given is worked out again when a bag of theirs is replaced, so a row that has counted stays as it was.
-- Another amount is another row that begins where the one before ends.
alter table promo_rule add column added_by text;
alter table promo_rule add constraint promo_rule_ends_after check (ends_at is null or ends_at >= starts_at);
alter table promo_rule add constraint promo_rule_one_at_a_time
  exclude using gist (tstzrange(starts_at, ends_at) with &&)
  where (active and kind = 'first_order_at_roastery' and market_id is null and roastery_id is null);

-- ---- Cities ------------------------------------------------------------------------------------------------------
alter table market add column added_by text;
-- Before a city opens, we know its middle: boxes are priced from there, and the state says which taxes count.
alter table market add constraint market_has_a_middle check (
  status = 'planned' or (center_city is not null and center_postal_code is not null and center_region is not null));

-- What a customer was promised on the day of the order: how long a bag waits, how long they can report a problem. Another
-- number in `market` counts for the next order.
alter table orders add column city_rules jsonb not null default '{}';
grant select (city_rules) on orders to eb_app;

-- "We write to everybody with an account 30 days before, and say what is different" (Web 11.9). The texts themselves are in the
-- code. Here stands from which day the next ones count, and what we said about them.
create table terms_change (
  starts_on   date primary key,
  changes     text[] not null check (cardinality(changes) between 1 and 12),
  told_at     timestamptz not null,
  added_by    text not null,
  check (starts_on >= (told_at at time zone 'UTC')::date + 29)
);
alter table terms_change enable row level security;
grant select, insert, delete on terms_change to eb_system;
create policy system_all on terms_change for all to eb_system using (true) with check (true);
grant select (starts_on, changes) on terms_change to eb_app;
create policy public_read on terms_change for select to eb_app using (true);

-- One message for each person. Until now the second owner of a shop had no line, so a second try wrote to them twice.
alter table message_sent drop constraint message_sent_dedupe_key_key;
alter table message_sent add constraint message_sent_once unique (dedupe_key, recipient);
