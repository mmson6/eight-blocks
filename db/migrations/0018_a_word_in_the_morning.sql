-- 0018_a_word_in_the_morning.sql
-- At 8:00 am people hear about the roasters they follow, about a coffee they waited for, and once about a coffee that
-- was new to them (docs/JOBS_AND_MESSAGES.md, parts 2 and 3). One message a day is the most. This remembers what
-- somebody has heard, so nobody hears the same thing twice.

create table told (
  who          text not null,            -- a fingerprint of the address, as in email_off. Never the address
  about        text not null,            -- 'roast:<id>', 'coffee:<id>', 'opened:<shop>', 'again:<coffee>', 'after:<order>'
  roastery_id  uuid references roastery (id) on delete cascade,
  told_on      date not null,
  primary key (who, about)
);
create index told_old_idx on told (told_on);
alter table told enable row level security;
grant select, insert, update, delete on told to hb_system;
create policy system_all on told for all to hb_system using (true) with check (true);

-- A search and "come to my area" are asked in one city, and the answer comes from there.
alter table waitlist add column market_id uuid references market (id) on delete cascade;
drop index waitlist_open_idx;
create unique index waitlist_open_idx on waitlist (kind, product_id, roastery_id, market_id, query, email)
  nulls not distinct where notified_at is null;

-- A set-up that stopped halfway gets two friendly letters, and no third (Web 5.39). `seen` is a fingerprint of all that
-- somebody types, sends or signs on the way to the opening, so any step starts the days again.
create table setup_quiet (
  roastery_id     uuid primary key references roastery (id) on delete cascade,
  seen            text not null,
  since           date not null,
  letters         smallint not null default 0 check (letters between 0 and 2),
  last_letter_on  date,
  check ((letters = 0) = (last_letter_on is null))
);
alter table setup_quiet enable row level security;
grant select, insert, update, delete on setup_quiet to hb_system;
create policy system_all on setup_quiet for all to hb_system using (true) with check (true);

-- Above which sum, and from how many payments on, a payment company has to send a shop the yearly form (1099-K).
-- Looked up by hand, like the tax rates.
create table tax_form_rule (
  region       text not null,            -- a state, or 'US' for everybody
  from_year    integer not null,         -- payments of this year and later
  above_cents  integer not null,
  payments     integer not null,         -- at least so many
  source       text not null,
  checked_on   date not null,
  primary key (region, from_year)
);
alter table tax_form_rule enable row level security;
grant select, insert, update on tax_form_rule to hb_system;
create policy system_all on tax_form_rule for all to hb_system using (true) with check (true);
insert into tax_form_rule (region, from_year, above_cents, payments, source, checked_on) values
  ('US', 2025, 2000000, 201, 'https://www.irs.gov/instructions/i1099k', '2026-12-25'),
  ('IL', 2020,  100000,   4, 'https://www.ilga.gov/legislation/ilcs/documents/003500050K703A.htm', '2026-12-25');
