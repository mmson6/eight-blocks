-- Somebody has pressed "Pay", and the bank has not answered yet. Until then what they pay for stands still. Before, a second press in the
-- same moment could work out the bag anew under the running payment, because somebody else had just bought the last one: the card was
-- charged $83.66 for an order of $60.90.
alter table checkout
  add column paying_since timestamptz,
  add column bank_asks boolean not null default false;
create index checkout_paying_idx on checkout (paying_since) where paying_since is not null;

-- The same for the invoice of a business. Nothing comes off it and nothing leaves it meanwhile.
alter table wholesale_bill add column paying_since timestamptz;
create index wholesale_bill_paying_idx on wholesale_bill (paying_since) where paying_since is not null;
