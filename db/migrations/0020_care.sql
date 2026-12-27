-- 0020_care.sql
-- What keeps the place in order without anybody pressing a button (docs/JOBS_AND_MESSAGES.md, parts 2, 4 and 5).

-- "To the middle of the market" needs an address the mail knows. Typed with the city (Web 10.16).
alter table market
  add column center_city         text,
  add column center_postal_code  text,
  add column center_region       text;
update market set center_city = 'Chicago', center_postal_code = '60604', center_region = 'IL' where slug = 'chicago';

-- A company that we lean on did not answer. More than three times in ten minutes wakes one of us.
create table trouble (
  id    bigint generated always as identity primary key,
  what  text not null,                 -- 'Stripe', 'EasyPost', 'Resend'
  at    timestamptz not null default now()
);
create index trouble_at_idx on trouble (at);
alter table trouble enable row level security;
grant select, insert, delete on trouble to eb_system;
create policy system_all on trouble for all to eb_system using (true) with check (true);

-- After 13 months single views and clicks go, and what stays is a number for each day.
create table listing_day (
  listing_id  uuid not null references listing (id) on delete cascade,
  day         date not null,
  kind        text not null,
  people      integer not null,
  primary key (listing_id, day, kind)
);
alter table listing_day enable row level security;
grant select, insert, update on listing_day to eb_system;
create policy system_all on listing_day for all to eb_system using (true) with check (true);
create index listing_event_old_idx on listing_event (occurred_at);
create index idempotency_key_old_idx on idempotency_key (created_at);
create index outbox_old_idx on outbox (delivered_at) where delivered_at is not null;
create index message_sent_old_idx on message_sent (created_at);

-- No mail on these days (https://about.usps.com/newsroom/events/). A holiday on a Sunday moves to the Monday after it. One on
-- a Saturday stays there, and the Friday before is a day like any other. Checked on 2026-12-25.
insert into carrier_holiday (on_date, name) values
  ('2027-01-01', 'New Year''s Day'), ('2027-01-18', 'Martin Luther King Jr. Day'), ('2027-02-15', 'Presidents'' Day'),
  ('2027-05-31', 'Memorial Day'), ('2027-06-19', 'Juneteenth'), ('2027-07-05', 'Independence Day'),
  ('2027-09-06', 'Labor Day'), ('2027-10-11', 'Columbus Day'), ('2027-11-11', 'Veterans Day'),
  ('2027-11-25', 'Thanksgiving'), ('2027-12-25', 'Christmas')
on conflict do nothing;

-- What we did in the admin pages is kept for 3 years. Nobody can delete a line of it, not even our own code: this
-- function only lets go of what is older, by the clock of the database.
create function forget_old_log() returns integer
  language sql security definer
  set search_path = public, pg_temp
  as $$
    with gone as (delete from audit_log where created_at < now() - interval '3 years' returning 1)
    select count(*)::int from gone
  $$;
revoke all on function forget_old_log() from public;
grant execute on function forget_old_log() to eb_system;

-- What the nightly tidying may let go of. Of a code we see when it ran out, and nothing else.
grant select (id, expires_at), delete on auth_verification to eb_system;
create policy system_read on auth_verification for select to eb_system using (true);
create policy system_delete on auth_verification for delete to eb_system using (true);
grant delete on listing_event to eb_system;
