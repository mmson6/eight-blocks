-- What a shop does on a normal day (Web group 7 and 14).

-- What else goes into a roast besides the orders from here: their own website, standing wholesale orders, the shelf.
alter table roast_extra_line
  add column place text not null default 'shelf' check (place in ('website', 'wholesale', 'shelf'));
create unique index roast_extra_line_once_idx on roast_extra_line (roast_id, product_id, place);

-- Who picked a bag up, for "Two named Ana that day" (Web 14.2), and the list of a day.
create index orders_fulfilled_idx on orders (roastery_id, fulfilled_at) where fulfilled_at is not null;

-- A pause without a last day: we remind the owners once.
alter table roastery add column pause_reminded_at timestamptz;

-- The disagreement of a shop, and how one of us settled it (Web 7.15).
alter table problem_report
  add column shop_settled_at   timestamptz,
  add column shop_was_right    boolean,
  add column shop_settled_text text;
grant select (shop_settled_at, shop_was_right, shop_settled_text) on problem_report to eb_app;

-- History cannot be deleted by our code, and that stays so. Only an order that never counted may go (Web 7.22).
create function remove_test_order(which uuid) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  if not exists (select 1 from orders where checkout_id = which)
     or exists (select 1 from orders where checkout_id = which and not is_test) then
    raise exception 'Only a test order can be removed' using errcode = 'insufficient_privilege';
  end if;
  delete from order_event where order_id in (select id from orders where checkout_id = which);
  delete from order_choice where order_id in (select id from orders where checkout_id = which);
  delete from message_sent where order_id in (select id from orders where checkout_id = which);
  delete from order_item where order_id in (select id from orders where checkout_id = which);
  delete from orders where checkout_id = which;
  delete from order_access_token where checkout_id = which;
  delete from checkout where id = which;
end $$;
revoke all on function remove_test_order(uuid) from public;
grant execute on function remove_test_order(uuid) to eb_system;
