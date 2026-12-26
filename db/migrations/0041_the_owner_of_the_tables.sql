-- `pnpm first-of-us` and `pnpm ten-sums` run with the login that owns the tables, and work as our own code does: they switch to
-- hb_system. A superuser may switch to every role. At a host such as Neon the owner is none, and PostgreSQL 16 gives whoever makes a
-- role only the right to hand it on, not to use it.
do $$
declare
  one text;
begin
  foreach one in array array['hb_app', 'hb_system', 'hb_numbers'] loop
    if not pg_has_role(current_user, one, 'SET') then
      execute format('grant %I to current_user with inherit false, set true', one);
    end if;
  end loop;
end $$;
