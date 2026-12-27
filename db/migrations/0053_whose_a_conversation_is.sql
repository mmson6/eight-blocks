-- 0053_whose_a_conversation_is.sql
-- A conversation about an order belongs to whoever has the order. It kept its own copy of the address instead, and the two went apart:
-- somebody wrote as a guest and signed in later, and could not see it any more. An address that was typed wrong, or that a stranger said
-- was theirs, stayed there and got our answers. And an order without an address ("Not my order") could have no conversation at all.
-- Now it follows the payment, like the order does.
alter table support_thread drop constraint support_thread_check;
alter table support_thread add constraint support_thread_is_somebodys
  check (user_id is not null or email is not null or order_id is not null);

create or replace function checkout_propagate_user_id() returns trigger
  language plpgsql
  as $$
begin
  if old.user_id is distinct from new.user_id then
    update orders set user_id = new.user_id where checkout_id = new.id;
  end if;
  update support_thread t
    set user_id = new.user_id, email = case when new.user_id is null then new.guest_email end
    from orders o where o.checkout_id = new.id and t.order_id = o.id;
  return null;
end $$;
drop trigger checkout_propagate_user_id on checkout;
create trigger checkout_propagate_user_id
  after update of user_id, guest_email on checkout
  for each row when (old.user_id is distinct from new.user_id or old.guest_email is distinct from new.guest_email)
  execute function checkout_propagate_user_id();

update support_thread t
  set user_id = c.user_id, email = case when c.user_id is null then c.guest_email end
  from orders o join checkout c on c.id = o.checkout_id where t.order_id = o.id;

-- Whoever holds the key to a payment reads what was written about it, as they read the order itself.
drop policy guest_read on support_thread;
create policy guest_read on support_thread for select to eb_app
  using (exists (select 1 from orders o where o.id = order_id and o.checkout_id = (select app_checkout_id())));
