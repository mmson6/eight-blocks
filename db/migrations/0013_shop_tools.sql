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
