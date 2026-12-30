-- "One trip" (Web 2.8) is one order with bags from two roasts. `roasted_on` is the day that stands on the bag. This is when somebody said so: an undo
-- takes back what the tap of the last ten minutes has said, and neither the bag from Tuesday nor "Only the Rwanda" of an hour ago (Web 7.17).
alter table order_item add column said_roasted_at timestamptz;
