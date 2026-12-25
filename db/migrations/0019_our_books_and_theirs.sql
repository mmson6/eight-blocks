-- 0019_our_books_and_theirs.sql
-- Every night our books are compared with the list of the payment company, line by line (docs/JOBS_AND_MESSAGES.md,
-- part 2). Every entry that moves money there says what it is about: a payment, our refund, our payout, a dispute.

alter table journal_entry add column ref text;
create index journal_entry_ref_idx on journal_entry (ref) where ref is not null;

create table stripe_day (
  day             date primary key,             -- a day of UTC, as they count
  lines           integer not null,             -- so many lines had their list
  fees_cents      integer not null,             -- what they took. Booked with the day
  to_bank_cents   bigint not null,              -- what went to our own bank
  differences     jsonb not null default '[]',  -- [{ "ref", "what", "theirs", "ours" }]
  checked_at      timestamptz not null,
  settled_at      timestamptz,                  -- one of us found out why (Web 10.15)
  settled_by      text,
  note            text
);
alter table stripe_day enable row level security;
grant select, insert, update on stripe_day to hb_system;
create policy system_all on stripe_day for all to hb_system using (true) with check (true);

-- A dispute at the customer's bank (Web 10.5). Some banks take no answer, and then there is no date for one.
alter table bank_dispute alter column respond_by drop not null;
alter table bank_dispute
  add column moved_cents  integer not null default 0,   -- what they took so far, with their fee. Below zero
  add column answered_at  timestamptz,
  add column answered_by  text,
  add column closed_at    timestamptz,
  add column cost_on      text check (cost_on in ('roastery', 'platform'));
create index bank_dispute_open_idx on bank_dispute (respond_by) where status = 'open';
