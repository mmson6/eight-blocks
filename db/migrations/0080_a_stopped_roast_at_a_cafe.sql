-- "All roasted" can say another day than the planned one: the evening before, or a day late. That day stands on the bags for a café too, so it is found
-- when that roast is stopped, and nobody serves it (docs/PROBLEMS.md, part 4). Until somebody says it, the planned day counts.
alter table wholesale_order_line
  add column roasted_on date,
  add column said_roasted_at timestamptz,
  -- It came off the invoice because of this one. So it comes off once, also if the same roast is stopped twice.
  add column stop_id uuid references batch_stop (id),
  add constraint wholesale_order_line_roasted_check check ((roasted_on is null) = (said_roasted_at is null));
-- What a stop has taken out of an order before it left: both sides read it on its page. If it had left all the same, it comes back into it.
alter table wholesale_order add column taken_out jsonb not null default '[]';
