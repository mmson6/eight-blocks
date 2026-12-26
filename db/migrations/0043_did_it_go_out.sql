-- Nobody pressed "It went out" on the day that a business was promised its coffee. We ask the shop once, on the next morning. From
-- then on this turn of a regular order holds up no other: the coffee of next week is roasted anyway (docs/WHOLESALE.md, part 8).

alter table wholesale_order add column asked_out_at timestamptz;

drop index wholesale_order_turn_idx;
create unique index wholesale_order_turn_idx on wholesale_order (regular_id)
  where status = 'placed' and regular_id is not null and asked_out_at is null;
create index wholesale_order_forgotten_idx on wholesale_order (goes_out_on)
  where status = 'placed' and asked_out_at is null;
