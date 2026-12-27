-- 0059_a_certificate_ends.sql
-- A certificate for selling coffee on counts for three years. A month before its end the business and the roaster hear about it, once.
-- Here stands the day of the certificate that they heard about. A new one has another day, and its end is told again.
alter table wholesale_account add column told_end_of date;
