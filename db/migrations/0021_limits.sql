-- 0021_limits.sql
-- Limits against misuse (docs/JOBS_AND_MESSAGES.md, part 6). How often something was asked for since the beginning of an
-- hour or a day. The key names what, and for whom: a shop, a person, or a fingerprint of an address on the network that
-- is another one every day. The address itself is never written down.
create table call_count (
  key    text not null,
  since  timestamptz not null,
  n      integer not null default 1,
  primary key (key, since)
);
create index call_count_old_idx on call_count (since);
alter table call_count enable row level security;
grant select, insert, update, delete on call_count to eb_system;
create policy system_all on call_count for all to eb_system using (true) with check (true);
