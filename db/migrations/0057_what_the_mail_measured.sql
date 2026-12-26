-- 0057_what_the_mail_measured.sql
-- The mail weighs and measures boxes, and takes the difference to what the label said from our balance at the label service
-- (https://support.easypost.com/hc/en-us/articles/360054382851-USPS-Automated-Package-Verification-APV). We carry it. A shop whose boxes are
-- often heavier or bigger than their labels gets a word from us.
create table postage_correction (
  id            text primary key,          -- the label service's own. News about the same one change the amount
  shipment_id   uuid not null references shipment (id) on delete cascade,
  roastery_id   uuid not null references roastery (id) on delete cascade,
  amount_cents  integer not null,          -- what it costs more. Below zero: less
  because       text not null,             -- the word of the mail: 'Weight'
  grams         integer check (grams > 0), -- what the mail found
  length_in     numeric(4,1),
  width_in      numeric(4,1),
  height_in     numeric(4,1),
  created_at    timestamptz not null
);
create index postage_correction_shop_idx on postage_correction (roastery_id, created_at);
create index postage_correction_shipment_idx on postage_correction (shipment_id);
alter table postage_correction enable row level security;
grant select, insert, update, delete on postage_correction to hb_system;
create policy system_all on postage_correction for all to hb_system using (true) with check (true);
