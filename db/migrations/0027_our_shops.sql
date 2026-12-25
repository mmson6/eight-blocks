-- 0027_our_shops.sql
-- What we do with a shop ourselves (Web 10.7, 10.8): stop its new orders, set its fees, say goodbye, let it come back.

-- "We stopped them. Our email says why." The owner reads it on Today, too.
alter table roastery
  add column held_note  text check (char_length(held_note) between 3 and 1000),
  add column held_by    text,
  add column held_at    timestamptz,
  add constraint roastery_held_by_us_says_why
    check (held_because is distinct from 'us' or (held_note is not null and held_by is not null and held_at is not null));

-- The day on which it was gone. Whoever comes back signs again, and begins with the fees that are on offer then.
alter table roastery add column left_at timestamptz;
update roastery r set left_at = coalesce(
    (select n.last_order_on::timestamptz from roastery_notice n where n.roastery_id = r.id), r.updated_at)
  where r.status = 'offboarded';

-- A notice can come from us, with a reason. Then only we take it back.
alter table roastery_notice
  add column by_us    boolean not null default false,
  add column because  text check (char_length(because) between 3 and 2000),
  add constraint our_notice_says_why check (not by_us or because is not null);

-- Who set a plan, for the history beside it. The change log keeps the rest.
alter table roastery_fee_assignment add column set_by text;

-- "Which license is right?" Each town and county has its own, so they hang off the city.
create table license_hint (
  market_id   uuid not null references market (id) on delete cascade,
  place       text not null check (char_length(place) between 2 and 60),
  paper       text not null check (char_length(paper) between 2 and 200),
  sort_order  smallint not null default 0,
  primary key (market_id, place)
);
alter table license_hint enable row level security;
grant select, insert, update, delete on license_hint to hb_system;
create policy system_all on license_hint for all to hb_system using (true) with check (true);

insert into license_hint (market_id, place, paper, sort_order)
select m.id, x.place, x.paper, x.sort_order
from market m, (values
  ('Chicago', 'Retail Food Establishment, 2 years', 1),
  ('Evanston', 'Food Establishment, to Dec 31', 2),
  ('DuPage County', 'County permit, to Nov 30', 3),
  ('Kane, Will', 'County permit, to Dec 31', 4),
  ('McHenry County', 'Health permit, to Apr 30', 5)) x (place, paper, sort_order)
where m.slug = 'chicago';

-- Somebody had a page who should not, and it never sold anything. We take it back: nobody is on its team any more, and
-- its short address is free again. For every other shop both rules stay as they were.
create or replace function roastery_keeps_an_owner() returns trigger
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

create or replace function link_name_stays() returns trigger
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
