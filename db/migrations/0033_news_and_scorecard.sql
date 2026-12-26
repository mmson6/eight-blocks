-- 0033_news_and_scorecard.sql
-- Version 1.1 for shops: a few words to their followers, and how well they keep their promises (Web 13.2, 13.3).

-- News go out at eight in the morning with everything else of that morning, so nobody gets two messages a day. Until then they
-- can be taken back. Only the server writes them: it checks the role, and its clock counts.
alter table announcement
  add column goes_out_on date not null,
  add column went_out_at timestamptz,
  alter column sent_at drop default,
  alter column sent_to set default 0,
  alter column sent_to set not null,
  add constraint only_what_went_out_was_read check (went_out_at is not null or sent_to = 0);
drop policy manager_insert on announcement;
revoke insert on announcement from hb_app;
create or replace function two_a_month() returns trigger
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

-- How a shop stands, worked out every night from its orders (`standingOf`). `stands` is what the lists of coffees ask: behind the
-- others after two bad months, and only for its own customers after three. In the first shops of a city it stays `with_others`,
-- and one of us calls instead.
create table shop_standing (
  roastery_id  uuid primary key references roastery (id) on delete cascade,
  standing     text not null check (standing in ('too_new', 'good', 'warned', 'behind', 'hidden')),
  since        date not null,
  stands       text not null default 'with_others' check (stands in ('with_others', 'behind', 'hidden')),
  counted_on   date not null,
  constraint a_place_has_a_reason check (stands = 'with_others' or stands = standing)
);
alter table shop_standing enable row level security;
grant select, insert, update, delete on shop_standing to hb_system;
create policy system_all on shop_standing for all to hb_system using (true) with check (true);
-- A list has to know who stands behind. Why is between the shop and us.
grant select (roastery_id, stands) on shop_standing to hb_app;
create policy everybody_reads_the_place on shop_standing for select to hb_app using (true);

-- A storm, or our own servers were down: what was promised for such a day counts for nobody.
create table excused_day (
  market_id  uuid not null references market (id) on delete cascade,
  day        date not null,
  why        text not null check (why in ('storm', 'outage')),
  added_by   text not null,
  added_at   timestamptz not null,
  primary key (market_id, day)
);
alter table excused_day enable row level security;
grant select, insert, update, delete on excused_day to hb_system;
create policy system_all on excused_day for all to hb_system using (true) with check (true);
