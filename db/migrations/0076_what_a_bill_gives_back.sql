-- 0076_what_a_bill_gives_back.sql
-- Something came off a delivery that was paid already, so it waits for the next bill of this roaster. It brings its tax and our commission
-- along. If nothing on that bill is taxed anymore, or our commission is lower by then, more of the two comes back than stands on the bill.
-- Until now that was left out, and the business lost its tax. The coffee itself never goes below zero, and neither does what is paid.
alter table wholesale_bill_part
  drop constraint wholesale_bill_part_tax_cents_check,
  drop constraint wholesale_bill_part_fee_cents_check,
  add constraint wholesale_bill_part_is_paid check (coffee_cents + tax_cents >= 0);
