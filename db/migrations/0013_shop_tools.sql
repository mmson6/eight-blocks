-- 0013: what the pages of group 8 need beyond 0007 (docs/OWNERS.md, parts 4 and 5).

-- After three nights without an answer we stop looking at a shop's own store, and Web 8.20 says so.
alter table store_link add column silent_nights integer not null default 0 check (silent_nights >= 0);

-- A writer that knows the time says it, such as a use case with its own clock. Everybody else gets the time of now.
create or replace function remember_who_changed() returns trigger language plpgsql as $$
begin
  if new.updated_at is not distinct from old.updated_at then new.updated_at := now(); end if;
  new.last_changed_by := coalesce(nullif(current_setting('app.user_id', true), ''), 'system');
  return new;
end $$;

-- 200 °F is 93.3 °C. With whole degrees an owner would read 199 the next time.
alter table brew_recipe alter column water_c type numeric(4,1);

-- What was in a set on the day it was sold: [{"product_id", "name", "grams"}]. The owner may change the set later, and the
-- roast plan, the stickers and a stopped batch still have to know what this customer was promised. null: no set.
alter table order_item add column made_of jsonb check (jsonb_typeof(made_of) = 'array');
create function remember_what_is_in_a_set() returns trigger language plpgsql as $$
begin
  select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.name, 'grams', s.grams) order by s.sort_order)
  into new.made_of
  from product_variant v
  join product_set_item s on s.set_id = v.product_id
  join product p on p.id = s.product_id
  where v.id = new.product_variant_id;
  return new;
end $$;
create trigger remember_what_is_in_a_set before insert on order_item
  for each row execute function remember_what_is_in_a_set();
