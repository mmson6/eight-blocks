-- 0011_after_buying.sql
-- What happens to an order after it is paid (docs/FLOWS.md), and what the pages of it need.

alter table shipment
  add column label_url     text,          -- a page to print
  add column last_news     text,          -- what the mail said last, for the customer's page
  add column last_news_at  timestamptz,
  -- The box came back, and it was decided how it goes on. From here on it does not "come back" any more.
  add column settled_at    timestamptz;
grant select (last_news, last_news_at, settled_at) on shipment to eb_app;

-- Who pays the next label when the customer does not: the shop after a closed door, we after a mistake of the
-- mail. Null: the customer has paid the postage, or the shop ships for free.
alter table orders
  add column label_on   text check (label_on in ('roastery', 'platform')),
  -- The day on which the box should leave. Without a scan by the next morning we ask the shop.
  add column leaves_on  date;
grant select (label_on, leaves_on) on orders to eb_app;

-- What a payout is made of. The books are the truth: a payout pays every line of "roastery_payable" that belongs
-- to an order the customer has, and that no payout has paid before.
alter table journal_entry add column payout_id uuid references payout (id);

alter table problem_report
  -- "Ask us to look again" (Web 3.16). Once: the second answer is final.
  add column second_look_at     timestamptz,
  add column second_note        text check (char_length(second_note) <= 2000),
  add column second_photo_keys  text[] not null default '{}',
  -- Why it ended without a decision.
  add column closed_because     text check (closed_because in ('turned_up', 'no_answer', 'nothing_wrong'));
grant select (order_item_id, second_look_at, second_note, second_photo_keys, closed_because, answers) on problem_report to eb_app;

-- A picture or a paper is sent before the form that needs it. The form names the row, and only whoever sent the
-- file can use it. A row that nobody used is deleted after two days, with its file.
create table upload (
  id           uuid primary key default gen_random_uuid(),
  key          text not null unique,
  kind         text not null check (kind in ('problem', 'evidence', 'coffee', 'shop', 'license', 'receipt')),
  sent_by      text not null,                -- a user, or "checkout:" and the payment of a guest
  roastery_id  uuid references roastery (id),
  created_at   timestamptz not null default now(),
  used_at      timestamptz
);
create index upload_unused_idx on upload (created_at) where used_at is null;
alter table upload enable row level security;
grant select, insert, update, delete on upload to eb_system;
create policy system_all on upload for all to eb_system using (true) with check (true);

-- Talking with us (Web 3.35). A guest reads the conversation of the payment their link opens, and the team reads
-- the lines about its own orders.
alter table support_thread
  add column problem_report_id  uuid references problem_report (id),
  add column solved_at          timestamptz,
  add column was_all_right      boolean,
  add column last_line_at       timestamptz not null default now();
create unique index support_thread_report_idx on support_thread (problem_report_id) where problem_report_id is not null;
create index support_thread_order_idx on support_thread (order_id) where order_id is not null;
grant select (problem_report_id, solved_at, was_all_right, last_line_at) on support_thread to eb_app;
create policy guest_read on support_thread for select to eb_app
  using (user_id is null and exists (select 1 from orders o where o.id = order_id
         and o.checkout_id = (select app_checkout_id())));
create policy team_read on support_thread for select to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

-- "Peachy as pour-over. Too light for milk." Only for the person who wrote it (Web 3.14).
alter table taste_answer add column note text check (char_length(note) <= 500);

-- The clock looks for these many times an hour.
create index orders_waiting_idx on orders (roast_date) where status in ('placed', 'scheduled', 'roasted');
create index problem_report_quiet_idx on problem_report (created_at)
  where status in ('tip_given', 'waits_for_photo', 'waits_for_customer');
create index refund_waiting_idx on refund (created_at) where status in ('waiting', 'sent');
