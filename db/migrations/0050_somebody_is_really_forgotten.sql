-- 0050_somebody_is_really_forgotten.sql
-- Two rules refused to forget somebody, and so nobody they were true for could delete their account.

-- What happened to an order stays written down, and the customer who pressed goes out of it. The old rule refused a customer without an
-- id, so whoever had ever changed, cancelled or reported something could not go. Somebody of a shop still has to stand there: they answer
-- for what they did.
alter table order_event drop constraint order_event_check1;
alter table order_event add constraint order_event_knows_the_shop
  check (actor_kind <> 'roastery_member' or actor_user_id is not null);

-- One email about an order goes to two people of a shop. When its customer goes, no address stays. An empty address stood in both rows, and
-- "one message goes to one address once" refused the second. No address is not an address: null.
alter table message_sent alter column recipient drop not null;

-- Somebody whom we stopped deletes their account. They stay stopped, or they would order again in the next minute, and their address
-- becomes a fingerprint, as with whoever said "Stop" (`email_off`).
alter table account_stop add column email_hash text;
alter table account_stop drop constraint account_stop_check;
alter table account_stop add constraint account_stop_is_somebody
  check (user_id is not null or email is not null or email_hash is not null);
create index account_stop_hash_idx on account_stop (email_hash) where lifted_at is null and email_hash is not null;
