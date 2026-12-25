-- 0017_somebody_leaves.sql
-- What people change about themselves (Web 4.3 to 4.7), and what is left when they leave.

-- A payment stays in our books when its customer is gone: they deleted their account, said "this order is not mine"
-- (Web 5.2), or seven years are over. Before, the database refused a payment without anybody.
alter table checkout add column forgotten_at timestamptz;
alter table checkout drop constraint checkout_check;
alter table checkout add constraint checkout_has_somebody
  check (user_id is not null or guest_email is not null or forgotten_at is not null);

-- The orders of somebody who left go on as orders of a guest, with this address, until the last one is over. Then the
-- address goes from here too (docs/JOBS_AND_MESSAGES.md, part 5).
alter table account_deletion add column email citext;
alter table account_deletion add constraint account_deletion_forgets check (done_at is null or email is null);

-- With which of Google and Apple somebody signs in, and since when. Never a key or a token. Somebody who takes their
-- email back ends what was added since, because it was not them.
grant select (id, user_id, provider_id, created_at), delete on auth_account to hb_system;
create policy system_read on auth_account for select to hb_system using (true);
create policy system_delete on auth_account for delete to hb_system using (true);
grant select (id, user_id, created_at), delete on auth_passkey to hb_system;
create policy system_read on auth_passkey for select to hb_system using (true);
create policy system_delete on auth_passkey for delete to hb_system using (true);

-- What happened to an order stays written down. Which customer pressed the button goes with the customer.
grant update (actor_user_id) on order_event to hb_system;

-- A line that a shop wrote to one of its followers, and the address of a calendar with a shop's dates, are closed to
-- our code, and still have to go with the person. The function does not say what was there.
create function forget_in_shops(who text) returns void
  language sql security definer
  set search_path = public, pg_temp
  as $$
    delete from regular_message where user_id = who;
    delete from calendar_feed where user_id = who;
  $$;
revoke execute on function forget_in_shops(text) from public;
grant execute on function forget_in_shops(text) to hb_system;
