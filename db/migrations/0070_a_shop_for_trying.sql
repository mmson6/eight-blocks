-- One made-up shop for the people at Apple and Google who try our apps (docs/decisions/0041), in a city that nobody else sees.

-- The day whose orders stand in it. null: a real shop.
alter table roastery add column sample_day date;
grant select (sample_day) on roastery to eb_app;
create unique index roastery_sample_idx on roastery ((sample_day is not null)) where sample_day is not null;

-- An order of this shop. For our books, our numbers and every standing it is a test order. Only the pages of its own shop show it like any other.
alter table orders add column is_sample boolean not null default false;
alter table orders add constraint orders_sample_is_a_test check (not is_sample or is_test);
grant select (is_sample) on orders to eb_app;

-- Accounts are made by whoever signs in. The made-up customers never do, and the two people who try our apps need theirs before their first visit.
create function person_for_trying(mail text, called text, made_at timestamptz) returns text
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  its text;
begin
  select id into its from auth_user where email = mail;
  if its is null then
    its := gen_random_uuid()::text;
    insert into auth_user (id, email, name, email_verified, created_at, updated_at) values (its, mail, called, true, made_at, made_at);
  end if;
  return its;
end $$;
revoke all on function person_for_trying(text, text, timestamptz) from public;
grant execute on function person_for_trying(text, text, timestamptz) to eb_system;

-- Every night the orders of the day before go, with whatever somebody has tried on them.
create function clear_sample_orders(shop uuid) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  these uuid[];
  carts uuid[];
begin
  select array_agg(id), array_agg(distinct checkout_id) into these, carts from orders where roastery_id = shop and is_sample;
  if these is null then
    return;
  end if;
  update support_thread set order_id = null where order_id = any (these);
  delete from shelf_bag where order_item_id in (select id from order_item where order_id = any (these));
  delete from batch_stop_order where order_id = any (these);
  delete from shipment where order_id = any (these);
  delete from order_choice where order_id = any (these);
  delete from order_event where order_id = any (these);
  delete from message_sent where order_id = any (these);
  delete from orders where id = any (these);
  delete from checkout where id = any (carts) and not exists (select 1 from orders o where o.checkout_id = checkout.id);
end $$;
revoke all on function clear_sample_orders(uuid) from public;
grant execute on function clear_sample_orders(uuid) to eb_system;

-- The test order of an owner has a label now, too: one with "Test" on it, which costs nothing (rule 59). One that somebody would have to pay for
-- stays impossible.
drop trigger not_for_a_test_order on shipment;
create function only_a_test_label() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  if new.label_ref is not null and new.label_ref not like 'test\_%' and (select o.is_test from orders o where o.id = new.order_id) then
    raise exception 'A test order has only a test label' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger shipment_only_test_label before insert or update on shipment
  for each row execute function only_a_test_label();
create or replace function remove_test_order(which uuid) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  if not exists (select 1 from orders where checkout_id = which)
     or exists (select 1 from orders where checkout_id = which and not is_test) then
    raise exception 'Only a test order can be removed' using errcode = 'insufficient_privilege';
  end if;
  update support_thread set order_id = null where order_id in (select id from orders where checkout_id = which);
  delete from shipment where order_id in (select id from orders where checkout_id = which);
  delete from order_event where order_id in (select id from orders where checkout_id = which);
  delete from order_choice where order_id in (select id from orders where checkout_id = which);
  delete from message_sent where order_id in (select id from orders where checkout_id = which);
  delete from order_item where order_id in (select id from orders where checkout_id = which);
  delete from orders where checkout_id = which;
  delete from order_access_token where checkout_id = which;
  delete from checkout where id = which;
end $$;
