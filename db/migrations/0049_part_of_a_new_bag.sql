-- A new order in place of a bad one can hold two coffees. If the shop cannot make first the one and then the other, money goes back twice,
-- and both times it belongs to the report that brought them. The index for "one report gives money once" refused the second, so the
-- customer waited for nothing.
--
-- `new_bag_id`: whose bags this money is for. Without it, taking the rest of such an order back also gave back a bag of the first order that
-- was fine. `look` 0: nobody decided anything about the report, its new bag did not come.
alter table refund
  add column new_bag_id uuid references orders (id),
  drop constraint refund_look_check,
  add constraint refund_look_check check (look in (0, 1, 2));
create index refund_new_bag_idx on refund (new_bag_id) where new_bag_id is not null;
drop index refund_once_for_a_report_idx;
create unique index refund_once_for_a_report_idx on refund (problem_report_id, look, postage_payment_id)
  nulls not distinct where problem_report_id is not null and status <> 'failed' and look > 0;
