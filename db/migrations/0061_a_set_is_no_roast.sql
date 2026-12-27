-- 0061_a_set_is_no_roast.sql
-- A set holds several coffees. Whoever finds mold in one cannot say which of them it was, and a stop of the set would leave the single
-- bags of the same roast on sale, and nobody who has one would hear of it. So each coffee in it is stopped by itself (`stopBag`).
create function a_set_is_no_roast() returns trigger language plpgsql as $$
begin
  if exists (select 1 from product p where p.id = new.product_id and p.kind = 'set') then
    raise exception 'a set is no roast: each coffee in it is stopped' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger a_set_is_no_roast before insert or update of product_id on batch_stop
  for each row execute function a_set_is_no_roast();
