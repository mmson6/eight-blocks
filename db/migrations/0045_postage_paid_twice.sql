-- Until orders close a customer may have a pickup mailed after all, take it back, and have it mailed once more. Each time it is a
-- payment of its own. The old index allowed one such payment for each order, so the card was charged and then the row refused.
--
-- Money that has come in is written down, always. What was paid for nothing goes back in the same moment
-- (`makeSettlePostage`). That nobody pays twice in two windows is held by `postage_payment_open_idx` and by the order itself:
-- it is a parcel already, so it cannot become one.
drop index postage_payment_ship_once_idx;
