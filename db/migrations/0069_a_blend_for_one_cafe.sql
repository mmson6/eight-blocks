-- A blend that only one café gets has no page here, so it is no `product`. Somebody weighs and roasts it all the same (roasters 4.1, rule 52). Its
-- batches stay in a table of their own, because what it loses says nothing about any coffee of the shop.
create table cafe_batch (
  roast_id     uuid not null references roast (id) on delete cascade,
  coffee_id    uuid not null references wholesale_coffee (id) on delete cascade,
  number       smallint not null check (number > 0),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  -- null: it was only ticked off.
  green_lb     numeric(6,2) check (green_lb > 0),
  -- null: it is in the roaster, or nobody has weighed it afterwards.
  roasted_lb   numeric(6,2) check (roasted_lb >= 0),
  weighed_at   timestamptz not null,
  weighed_by   text not null,
  primary key (roast_id, coffee_id, number),
  constraint cafe_batch_loses check (roasted_lb is null or roasted_lb <= green_lb)
);
create index cafe_batch_shop_idx on cafe_batch (roastery_id);
alter table cafe_batch enable row level security;
grant select, insert, update, delete on cafe_batch to eb_system;
create policy system_all on cafe_batch for all to eb_system using (true) with check (true);
grant select, insert, update, delete on cafe_batch to eb_app;
create policy team_all on cafe_batch for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

-- When the shop roasts it, among its other coffees. null: nobody has sorted it yet.
alter table wholesale_coffee add column roast_place smallint check (roast_place > 0);
