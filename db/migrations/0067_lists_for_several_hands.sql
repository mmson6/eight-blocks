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
-- The law wants the name and the address of whoever has packed food. Most bags have a label of their own with it (rule 83). null: we have not
-- asked yet.
alter table roastery add column sticker_with_address boolean;
-- "The shelf is right", before the shop closes. The line on Today is gone then, on every device.
alter table roastery
  add column shelf_counted_at timestamptz,
  add column shelf_counted_by text;
grant select (shelf_counted_at, shelf_counted_by) on roastery to eb_app;
grant select (sticker_with_address), update (sticker_with_address) on roastery to eb_app;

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
alter table green_purchase drop constraint green_purchase_cents_per_lb_check;
alter table green_purchase add constraint green_purchase_cents_per_lb_check
  check (cents_per_lb > 0 or (needs_price and cents_per_lb = 0));

-- Staff see what comes and what is there, and never what it costs. So these two answer without a price.
create function app_green_on_its_way(shop uuid)
  returns table (id uuid, lot_id uuid, name text, pounds numeric, bag_lb numeric, ordered_on date, expected_on date, from_whom text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select g.id, l.id, l.name, g.pounds, l.bag_lb, g.ordered_on, g.expected_on, s.name
    from green_purchase g join green_lot l on l.id = g.green_lot_id left join supplier s on s.id = l.supplier_id
    where g.roastery_id = shop and g.arrived_on is null and shop = any (app_roastery_ids('staff'))
    order by g.expected_on nulls last, l.name
  $$;
-- "It is here." `purchase` null: nobody has ordered it here. Then it takes the last price of this coffee until somebody types the real one.
-- Returns null when it had arrived already.
create function app_green_is_here(shop uuid, purchase uuid, lot uuid, new_name text, how_much numeric, on_day date, said_by text, said_at timestamptz)
  returns table (purchase_id uuid, lot_name text)
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    its_lot uuid := lot;
    its_id  uuid;
  begin
    if not shop = any (app_roastery_ids('staff')) then
      raise exception 'not theirs' using errcode = '42501';
    end if;
    if purchase is not null then
      update green_purchase set arrived_on = on_day, pounds = how_much, arrived_said_by = said_by, needs_price = true
        where id = purchase and roastery_id = shop and arrived_on is null returning id, green_lot_id into its_id, its_lot;
      return query select its_id, l.name from green_lot l where l.id = its_lot and its_id is not null;
      return;
    end if;
    if its_lot is null then
      insert into green_lot (roastery_id, name, created_at) values (shop, new_name, said_at) returning id into its_lot;
    elsif not exists (select 1 from green_lot where id = its_lot and roastery_id = shop) then
      return;
    end if;
    insert into green_purchase (roastery_id, green_lot_id, pounds, cents_per_lb, arrived_on, added_by, created_at, arrived_said_by, needs_price)
    values (shop, its_lot, how_much,
            coalesce((select cents_per_lb from green_purchase where green_lot_id = its_lot and cents_per_lb > 0
                      order by coalesce(arrived_on, ordered_on) desc, created_at desc limit 1), 0),
            on_day, said_by, said_at, said_by, true)
    returning id into its_id;
    return query select its_id, l.name from green_lot l where l.id = its_lot;
  end
  $$;
create function app_green_we_have(shop uuid) returns table (id uuid, name text, bag_lb numeric)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select l.id, l.name, l.bag_lb from green_lot l
    where l.roastery_id = shop and l.closed_on is null and shop = any (app_roastery_ids('staff')) order by l.name
  $$;
create function app_green_arrived_on(shop uuid, on_day date) returns table (lot_id uuid, name text, pounds numeric, said_by text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select l.id, l.name, g.pounds, coalesce(g.arrived_said_by, g.added_by)
    from green_purchase g join green_lot l on l.id = g.green_lot_id
    where g.roastery_id = shop and g.arrived_on = on_day and shop = any (app_roastery_ids('staff')) order by g.created_at
  $$;
revoke all on function app_green_we_have(uuid), app_green_arrived_on(uuid, date) from public;
grant execute on function app_green_we_have(uuid), app_green_arrived_on(uuid, date) to eb_app;
revoke all on function app_green_on_its_way(uuid), app_green_is_here(uuid, uuid, uuid, text, numeric, date, text, timestamptz) from public;
grant execute on function app_green_on_its_way(uuid), app_green_is_here(uuid, uuid, uuid, text, numeric, date, text, timestamptz) to eb_app;

-- ---- The week so far --------------------------------------------------------------------------------------------------------------

-- What was sold on one day until a certain minute, so that a Friday afternoon can be compared with the last one. A café's bag has no hour.
create function app_sold_until(shop uuid, on_day date, here timestamptz, own timestamptz) returns table (place text, cents bigint)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    with zone as (select timezone as tz from roastery where id = shop and app_may_count(shop)),
    rows (place, cents) as (
      select 'eightblocks', (case o.new_bag_on when 'roastery' then 0 else i.unit_price_cents end * i.quantity)::bigint
      from zone join orders o on o.roastery_id = shop join order_transfer t on t.order_id = o.id join order_item i on i.order_id = o.id
      where o.status <> 'draft' and not o.is_test and (t.released_at at time zone tz)::date = on_day and t.released_at <= here
      union all
      select 'eightblocks', -f.coffee_cents::bigint
      from zone join orders o on o.roastery_id = shop join refund f on f.order_id = o.id
      where f.undoes_sale and f.status <> 'failed' and (f.created_at at time zone tz)::date = on_day and f.created_at <= here
      union all
      select o.place, l.amount_cents::bigint
      from zone join imported_order o on o.roastery_id = shop join imported_order_line l on l.imported_order_id = o.id
      where l.what = 'coffee' and (o.sold_at at time zone tz)::date = on_day and o.sold_at <= own
      union all
      select 'wholesale', b.cents::bigint from zone, app_wholesale_out(shop, on_day, on_day) b)
    select r.place, sum(r.cents)::bigint from rows r group by r.place
  $$;
revoke all on function app_sold_until(uuid, date, timestamptz, timestamptz) from public;
grant execute on function app_sold_until(uuid, date, timestamptz, timestamptz) to eb_app;

-- ---- An invoice came by email --------------------------------------------------------------------------------------------------------

-- The job that reads the numbers may say this, too. It names the shop and the paper, and nothing of what stands on it.
drop policy job_insert on outbox;
create policy job_insert on outbox for insert to eb_numbers
  with check (kind in ('week_ready', 'month_ready', 'number_missing', 'order_green', 'tax_date', 'cash_low',
                       'source_stopped', 'invoice_came')
              and only_ids_and_dates(payload));

-- ---- Two apps, and each has an oldest version that still works for everything --------------------------------------------------------

insert into switch (key, enabled, value) values ('min_roaster_app_version', true, '1.0');

-- ---- A name that nobody can call out ----------------------------------------------------------------------------------------------

-- What the counter, the sticker and the page at the counter show in place of the name that somebody has typed: letters that the counter can
-- read, or the number of the order in place of an insult.
alter table orders
  add column name_for_counter text check (char_length(name_for_counter) between 1 and 100),
  add column hides_name       boolean not null default false;
-- A bag that belongs to nobody any more is listed until somebody has taken it off the shelf.
alter table orders
  add column off_shelf_at timestamptz,
  add column off_shelf_by text;
grant select (off_shelf_at) on orders to eb_app;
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
