-- A roastery is sold in the middle of a week. The old owner gets what they have earned until then, and the new one gets the rest of the same
-- week, at another bank. So there is one payout for each period and each bank, and not one for each period.
alter table payout drop constraint payout_once;
alter table payout add constraint payout_once unique (roastery_id, kind, period_start, stripe_account_id);
