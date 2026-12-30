-- How much of a coffee the plan wanted when its first batch went into the roaster (roasters 4.2, rule 16). If somebody changes the amounts after
-- that, what is weighed or roasted stays as it is, and only what is missing is divided anew.
create table roast_began (
  roast_id     uuid not null references roast (id) on delete cascade,
  -- A coffee of the shop, or a blend that only one café gets.
  coffee_id    uuid not null,
  roastery_id  uuid not null references roastery (id) on delete cascade,
  -- Roasted, for everybody who gets some of it.
  grams        integer not null check (grams > 0),
  began_at     timestamptz not null,
  primary key (roast_id, coffee_id)
);
create index roast_began_shop_idx on roast_began (roastery_id);
alter table roast_began enable row level security;
grant select, insert, update, delete on roast_began to eb_system;
create policy system_all on roast_began for all to eb_system using (true) with check (true);
grant select, insert on roast_began to eb_app;
create policy team_all on roast_began for all to eb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
