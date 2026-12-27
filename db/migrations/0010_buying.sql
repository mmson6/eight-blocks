-- 0010_buying.sql
-- What the first real purchase needed (docs/FLOWS.md, part 2).

-- EB-1042. A payment with several orders gives them letters: EB-1042-A, EB-1042-B.
create sequence checkout_number start 1001;
grant usage on sequence checkout_number to eb_system;

alter table checkout
  add column number    bigint not null default nextval('checkout_number') unique,
  -- What the customer asked for: sizes, pickup or box, name, address. The server prices it again before the
  -- card is charged. Emptied when the checkout is paid or over, because the orders hold what counts.
  add column wish      jsonb,
  -- "Paid with Visa ending 6411"
  add column card_brand  text,
  add column card_last4  text check (card_last4 ~ '^[0-9]{4}$'),
  -- Cards that were refused. After five of them we stop (docs/JOBS_AND_MESSAGES.md, part 6).
  add column declines  integer not null default 0 check (declines >= 0);

-- What a card payment costs. A setting like the others, because the card company can change it.
alter table market
  add column card_rate_bps     integer not null default 290 check (card_rate_bps between 0 and 1000),
  add column card_fixed_cents  integer not null default 30  check (card_fixed_cents between 0 and 500);

alter table order_item
  -- The roast that makes this bag. An order for one trip can wait for two roasts, and then
  -- `orders.roast_id` is the later one. null: the bag was roasted before it was sold.
  add column roast_id       uuid references roast (id),
  add column size_snapshot  text not null default '',
  add column grams          integer check (grams > 0);
create index order_item_roast_idx on order_item (roast_id) where roast_id is not null;

-- One transfer for each payout. The money of an order waits on our account at Stripe until its Friday, so a
-- refund before that needs no transfer back.
alter table payout add column stripe_transfer_id text unique;
alter table order_transfer drop column stripe_transfer_id;
