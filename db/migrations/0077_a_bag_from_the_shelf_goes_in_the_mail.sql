-- 0077_a_bag_from_the_shelf_goes_in_the_mail.sql
-- "Ship it instead" for a bag that is on the shelf already, or that nobody came for in time. It waits for its box from then on, so it is "roasted" and not
-- "ready": nobody reads "Come by until 3:00 pm" about a bag that goes in the mail. New is only 'expired>roasted'.
create or replace function order_step_is_possible() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  by_the_roastery constant text[] := array[
    'placed>roasted', 'scheduled>roasted', 'roasted>scheduled', 'scheduled>placed', 'placed>ready',
    'roasted>ready', 'placed>fulfilled', 'scheduled>fulfilled', 'roasted>fulfilled', 'ready>fulfilled',
    'expired>fulfilled', 'fulfilled>ready',
    -- "On the shelf" was a wrong tap, within two minutes.
    'ready>roasted', 'ready>placed',
    -- The bag is torn or gone, and there is no other one.
    'roasted>placed', 'expired>placed'];
  by_us constant text[] := by_the_roastery || array[
    'draft>placed', 'placed>scheduled', 'placed>cancelled', 'ready>expired',
    'placed>shipped', 'scheduled>shipped', 'roasted>shipped', 'ready>shipped', 'expired>shipped',
    'shipped>roasted', 'shipped>fulfilled', 'expired>roasted',
    'placed>refunded', 'scheduled>refunded', 'roasted>refunded', 'ready>refunded', 'shipped>refunded',
    'fulfilled>refunded', 'expired>refunded'];
  step constant text := old.status || '>' || new.status;
begin
  if step = any (case when current_user = 'eb_app' then by_the_roastery else by_us end) then
    return new;
  end if;
  raise exception 'An order cannot go from % to %', old.status, new.status using errcode = 'check_violation';
end $$;
