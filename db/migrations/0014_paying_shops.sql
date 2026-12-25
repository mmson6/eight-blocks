-- 0014: money to the shops, the team, and the way from a page to a shop (Web groups 6 and 9).

-- A line of the books is paid by one payout. The coffee money and the sales tax of one order stand in the same entry and
-- leave in two payouts, so the mark belongs to the line and not to the entry.
alter table journal_entry drop column payout_id;
alter table posting add column payout_id uuid references payout (id);
create index posting_open_idx on posting (account_id) where payout_id is null;
create index posting_payout_idx on posting (payout_id) where payout_id is not null;
-- The books are written once. This mark is the only thing that is ever added to a line, and it stays.
grant update (payout_id) on posting to hb_system;
create policy system_pays on posting for update to hb_system using (true) with check (true);
create function a_line_is_paid_once() returns trigger language plpgsql as $$
begin
  raise exception 'This line of the books is paid already' using errcode = 'check_violation';
end $$;
create trigger a_line_is_paid_once before update of payout_id on posting
  for each row when (old.payout_id is not null and new.payout_id is distinct from old.payout_id)
  execute function a_line_is_paid_once();

alter table payout
  -- Whose bank it went to. A roastery can change hands, and the money earned before belongs to whoever earned it.
  add column stripe_account_id  text,
  add column sent_at            timestamptz,
  -- A payout that came back is sent again from the same row. The number makes a new key for Stripe.
  add column tries              integer not null default 1 check (tries between 1 and 20);

alter table roastery
  -- "In the account ending 2207" (Web 9.1). Stripe tells us these four digits and no more.
  add column bank_last4  text check (bank_last4 ~ '^[0-9]{4}$');

-- How often a shop sends its sales tax form decides when its tax leaves in a payout. The table with the owner's numbers
-- stays closed to us: this answers with one word and nothing else.
create function files_sales_tax_every(shop uuid) returns text
  language sql stable security definer
  set search_path = public, pg_temp
  as $$ select s.sales_tax_every from numbers_setting s where s.roastery_id = shop $$;
revoke all on function files_sales_tax_every(uuid) from public;
grant execute on function files_sales_tax_every(uuid) to hb_system;

-- "You both get an email. Nothing changes until both say yes" (Web 9.7, 5.75). `accepted_at` is the yes of the new owner.
alter table ownership_transfer add column confirmed_at timestamptz;

-- Whoever leaves a team takes nothing along: what they heard about ends, and so does the address of their calendar.
create function member_leaves() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  delete from roastery_alert where roastery_id = old.roastery_id and user_id = old.user_id;
  delete from calendar_feed where roastery_id = old.roastery_id and user_id = old.user_id;
  return old;
end $$;
revoke all on function member_leaves() from public;
create trigger member_leaves after delete on roastery_member
  for each row execute function member_leaves();

-- "Send me my customers, orders and statements as files" (Web 9.6).
alter table roastery_notice add column send_files boolean not null default true;

-- The signed plan is written in the same transaction that opens the shop, for the moment in which it opens. So the plan
-- to compare with is the newest one, whatever the clock of the database says.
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
    (select p.id from fee_plan p where p.code = 'standard')) into plan_now;
  if fee_is_dearer(plan_now, signed_plan) then
    raise exception 'This shop signed a cheaper fee plan' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- "Add a roastery we do not have" (Web 6.13). One of us looks, and makes the page.
create table listing_suggestion (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 2 and 80),
  address      text not null check (char_length(address) between 5 and 200),
  web          text check (char_length(web) <= 200),
  person_name  text not null check (char_length(person_name) <= 80),
  email        citext not null,
  created_at   timestamptz not null default now(),
  handled_at   timestamptz,
  -- The page we made of it, or null: we said no.
  listing_id   uuid references listing (id) on delete set null,
  answer       text check (char_length(answer) <= 500)
);
create index listing_suggestion_open_idx on listing_suggestion (created_at) where handled_at is null;
alter table listing_suggestion enable row level security;
grant select, insert, update, delete on listing_suggestion to hb_system;
create policy system_all on listing_suggestion for all to hb_system using (true) with check (true);

-- A claim says which paper came with it (Web 6.17, 6.11), and what the public contact was when we wrote or called.
alter table listing_claim
  add column license_id    uuid references roastery_license (id),
  add column file_key      text,
  add column sent_to       text,
  add column person_name   text check (char_length(person_name) <= 80),
  -- The moment in which a machine or one of us said that the proof holds. The owner of the page may still be asked.
  add column proof_held_at timestamptz,
  -- How many codes and calls went out, so that nobody lets us ring a shop all day.
  add column sends         smallint not null default 0,
  add column last_sent_at  timestamptz;
grant select (person_name, proof_held_at, sends, last_sent_at) on listing_claim to hb_app;

-- The team's calls go through our server, which checks the owner first.
grant select (payouts_enabled, bank_last4) on roastery to hb_numbers;
