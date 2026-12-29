-- Lists, papers and numbers of a shop (docs/decisions/0040): what several people do at the same time, one roast without a coffee, and what
-- was typed wrong.

-- ---- At the packing table ---------------------------------------------------------------------------------------------------------

-- One tick for each bag. Two people pack with two devices, and both see the same ticks. `bag`: the second one of "2 × Marcala".
create table packed_bag (
  order_item_id  uuid not null references order_item (id) on delete cascade,
  bag            smallint not null default 1 check (bag > 0),
  roastery_id    uuid not null references roastery (id) on delete cascade,
  packed_at      timestamptz not null,
  packed_by      text not null,
  primary key (order_item_id, bag)
);
create index packed_bag_shop_idx on packed_bag (roastery_id, packed_at);

-- ---- Beside the roaster -----------------------------------------------------------------------------------------------------------

-- In which order a shop roasts its coffees. It stays for the next time.
create table roast_order (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  product_id   uuid not null references product (id) on delete cascade,
  place        smallint not null check (place > 0),
  primary key (roastery_id, product_id)
);

-- A batch between its two weights. The green coffee is weighed, and it is in the roaster or waits for it. With the second weight it goes into
-- `roast_batch`, and the row goes. `is_checked`: a shop that types its weights elsewhere has only ticked it off.
create table batch_in_work (
  roast_id     uuid not null references roast (id) on delete cascade,
  product_id   uuid not null references product (id) on delete cascade,
  number       smallint not null check (number > 0),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  green_lb     numeric(6,2) check (green_lb > 0),
  is_checked   boolean not null default false,
  weighed_at   timestamptz not null,
  weighed_by   text not null,
  primary key (roast_id, product_id, number),
  constraint batch_in_work_says_something check (is_checked or green_lb is not null)
);

alter table roast_batch
  -- Why it lost more than usual, in the words of whoever weighed it (roasters 4.5).
  add column because      text check (because in ('darker', 'scale', 'got_away')),
  -- It got away from them. Its green coffee is gone, and none of it is packed.
  add column got_away     boolean not null default false,
  -- Somebody has corrected a weight. What stood there before stays readable.
  add column was_green_lb   numeric(6,2),
  add column was_roasted_lb numeric(6,2),
  add column corrected_at   timestamptz,
  add column corrected_by   text;

-- What the printer for labels printed last, from whichever device: stickers for bags and labels for boxes have another size.
alter table roastery
  add column printed_last    text check (printed_last in ('stickers', 'labels')),
  add column printed_last_at timestamptz;
grant select (printed_last, printed_last_at) on roastery to eb_app;

-- ---- Sold out for one roast -------------------------------------------------------------------------------------------------------

-- Nobody can order this coffee for this roast any more. For the next one it is there again, and nobody has to remember it.
create table roast_without (
  roast_id    uuid not null references roast (id) on delete cascade,
  product_id  uuid not null references product (id) on delete cascade,
  set_by      text not null,
  set_at      timestamptz not null,
  primary key (roast_id, product_id)
);

-- ---- Green coffee -----------------------------------------------------------------------------------------------------------------

alter table green_purchase
  -- Whoever unloads it can say so, without seeing a price.
  add column arrived_said_by text,
  -- The price is still missing: "They are here" came first.
  add column needs_price boolean not null default false,
  add column corrected_at timestamptz,
  add column corrected_by text;

-- ---- A name that nobody can call out ----------------------------------------------------------------------------------------------

-- What the counter, the sticker and the page at the counter show in place of the name that somebody has typed: letters that the counter can
-- read, or the number of the order in place of an insult.
alter table orders
  add column name_for_counter text check (char_length(name_for_counter) between 1 and 100),
  add column hides_name       boolean not null default false;
-- That a shop hides a name is between the shop and us.
grant select (name_for_counter) on orders to eb_app;
-- They have said it once. It counts for the next orders, too.
alter table customer_profile add column name_for_counter text check (char_length(name_for_counter) between 1 and 100);

-- ---- Who may read and write -------------------------------------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['packed_bag', 'roast_order', 'batch_in_work', 'roast_without'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_system', t);
    execute format('create policy system_all on %I for all to eb_system using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on %I to eb_app', t);
  end loop;
end $$;
create policy team_all on packed_bag for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy team_all on roast_order for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy team_all on batch_in_work for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
-- What can be ordered is public, as the roasts are.
create policy public_read on roast_without for select to eb_app
  using (exists (select 1 from roast r where r.id = roast_id));
create policy team_write on roast_without for all to eb_app
  using (exists (select 1 from roast r where r.id = roast_id and r.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])))
  with check (exists (select 1 from roast r where r.id = roast_id and r.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));
