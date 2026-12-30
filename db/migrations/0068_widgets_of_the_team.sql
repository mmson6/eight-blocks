-- The widgets of the app for roasteries (roasters 9.4). An iPhone lets our server wake an app two or three times an hour, and in a shop something
-- changes more often than that. So each phone remembers what it was told the last time, and when.

alter table device add column shop_stamp text;
alter table device add column shop_told_at timestamptz;
comment on column device.shop_stamp is 'What the shops of this person looked like when we woke this phone for its widgets the last time';
