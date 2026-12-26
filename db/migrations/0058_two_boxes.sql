-- 0058_two_boxes.sql
-- A label was called off, another box of the same order went out, and then the mail sees the first label, too. Nothing comes back for it, so
-- its price stands in the books again. The order follows the other box.
alter table shipment
  add column used_anyway_at timestamptz,
  add constraint only_a_label_that_was_called_off check (used_anyway_at is null or status = 'cancelled');

alter table order_event drop constraint order_event_kind_check;
alter table order_event add constraint order_event_kind_check check (kind in (
  'placed', 'scheduled', 'changed', 'moved', 'roasted', 'ready', 'hold_extended', 'handed_over',
  'label_printed', 'label_cancelled', 'second_box', 'shipped', 'late', 'returned', 'reshipped', 'delivered',
  'expired', 'cancelled', 'refunded', 'problem_reported', 'problem_decided', 'customer_notified', 'undone',
  'shop_asked', 'shop_answered', 'batch_stopped', 'batch_choice'));
