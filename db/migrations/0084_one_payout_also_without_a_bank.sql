-- Since 0083 a payout is one for its period and its bank. One without a bank was never the same as another one, so the database would have
-- taken two of them for the same week.
alter table payout drop constraint payout_once;
alter table payout add constraint payout_once unique nulls not distinct (roastery_id, kind, period_start, stripe_account_id);
