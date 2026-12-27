-- A mistake of ours: a page, a call or a job stopped where it should not. The page says "we already know about it", and this is how.
-- One row for each fault, however often it comes. It says where, and what the program said, and nothing about whom it hit
-- (docs/JOBS_AND_MESSAGES.md, parts 4 and 5).

create table mistake (
  id        uuid primary key default gen_random_uuid(),
  side      text not null check (side in ('api', 'worker', 'website', 'browser')),
  place     text not null,                          -- 'POST /v1/shop/checkout', '/[market]/roasters/[slug]', 'job payouts'
  said      text not null,                          -- 'TypeError: x is not a function'
  times     integer not null default 1 check (times > 0),
  first_at  timestamptz not null,
  last_at   timestamptz not null,
  trace     text,                                   -- of the last time: the word to look for in the log
  device    text,                                   -- of the last time, from a browser: 'Safari on iPhone'
  fixed_at  timestamptz,                            -- one of us said so. If it comes back, it is open again
  unique (side, place, said),
  check (first_at <= last_at)
);
create index mistake_last_idx on mistake (last_at);
alter table mistake enable row level security;
grant select, insert, update, delete on mistake to eb_system;
create policy system_all on mistake for all to eb_system using (true) with check (true);
