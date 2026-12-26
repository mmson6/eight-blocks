-- 0035_gifts.sql
-- Version 1.2: coffee for somebody else (Web 12.9 and 12.12). The table `gift` is from 0006, and nobody has used it yet.

-- Whoever pays is the customer. Whoever drinks it is somebody else: nobody asks the giver whether it was good, and nothing runs
-- out at their home.
alter table orders add column is_gift boolean not null default false;
create index orders_gift_idx on orders (user_id) where is_gift;
-- A shop reads both on its lists. The names and the note stay with the server, which hands them out with the order.
grant select (is_gift, waits_for_address) on orders to hb_app;

alter table gift
  drop constraint gift_link_is_whole,
  drop constraint gift_link_needs_email,
  -- The link in the email carries our signature, the order and the number of the letter. So nothing secret has to lie here.
  drop column token_hash,
  -- Until when somebody can answer is the order-by time of its roast, and that one can move.
  drop column answer_by,
  add column asked_at timestamptz,
  add column asks integer not null default 0 check (asks >= 0),
  -- A roast went by without an answer, and we asked once more.
  add column asked_again_at timestamptz,
  -- Whose hands typed the address. One that the friend typed is never shown to the giver.
  add column answered_by text check (answered_by in ('friend', 'giver')),
  add column bounced_at timestamptz,
  add constraint asked_is_whole check (
    (asked_at is null) = (give_up_at is null) and (asked_at is null or (to_email is not null and asks > 0))),
  add constraint an_answer_is_somebodys check ((answered_at is null) = (answered_by is null));
create index gift_waits_idx on gift (give_up_at) where answered_at is null and asked_at is not null;

-- Nobody said where it goes within fourteen days: the giver has the money back, and it is nobody's fault.
alter table refund drop constraint refund_reason_check;
alter table refund add constraint refund_reason_check check (reason in (
  'cancelled', 'cannot_make', 'moved', 'problem', 'taste', 'not_arrived', 'goodwill',
  'batch_stopped', 'charged_twice', 'discount', 'became_pickup', 'gift_unanswered'));
