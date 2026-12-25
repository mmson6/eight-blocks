-- 0003_row_level_security.sql
-- Row-level security (RLS): the database itself refuses to return or change rows the
-- current actor may not touch, even if application code forgets a WHERE clause.
--
-- How it fits together (see docs/ARCHITECTURE.md, "Security"):
--   * Two group roles. hb_app: a visitor, customer, or roastery member. hb_system: our own
--     trusted code (checkout, webhooks, worker, admin tools).
--   * The API logs in as a role that owns nothing and inherits nothing. Every transaction
--     starts by choosing one of the two roles and stating who the actor is
--     (packages/adapters/src/postgres/actor.ts). A query outside that gets "permission denied".
--   * Policies read the actor from transaction-local settings: app.user_id, app.checkout_id.
--
-- RULE: every new table enables RLS and declares its policies in the same migration.
-- A test fails if a table in this schema has RLS off.

do $$
begin
  begin
    create role hb_app nologin;
  exception when duplicate_object or unique_violation then null;
  end;
  begin
    create role hb_system nologin;
  exception when duplicate_object or unique_violation then null;
  end;
end $$;

grant usage on schema public to hb_app, hb_system;

-- ---------------------------------------------------------------------------
-- Who is asking
-- ---------------------------------------------------------------------------

-- The signed-in user, or null for a visitor.
create function app_user_id() returns text
  language sql stable
  as $$ select nullif(current_setting('app.user_id', true), '') $$;

-- Set when a guest opens the link in their receipt: they may see that one checkout.
create function app_checkout_id() returns uuid
  language sql stable
  as $$ select nullif(current_setting('app.checkout_id', true), '')::uuid $$;

-- Roasteries the current user works at, with at least the given role.
-- 'staff' = anyone on the team, 'manager' = owner or manager, 'owner' = owner only.
-- SECURITY DEFINER: it reads roastery_member with the owner's rights, so the policies on
-- roastery_member can call it without recursing into themselves.
create function app_roastery_ids(min_role text) returns uuid[]
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select coalesce(array_agg(m.roastery_id), '{}')
    from roastery_member m
    where m.user_id = nullif(current_setting('app.user_id', true), '')
      and case min_role
            when 'staff' then true
            when 'manager' then m.role in ('owner', 'manager')
            when 'owner' then m.role = 'owner'
            else false
          end
  $$;

revoke all on function app_user_id(), app_checkout_id(), app_roastery_ids(text) from public;
grant execute on function app_user_id(), app_checkout_id(), app_roastery_ids(text) to hb_app, hb_system;

-- ---------------------------------------------------------------------------
-- Every table: RLS on, and hb_system may do everything
-- ---------------------------------------------------------------------------

do $$
declare t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'public' and tablename <> 'schema_migration'
  loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to hb_system', t);
    execute format('create policy system_all on %I for all to hb_system using (true) with check (true)', t);
  end loop;
end $$;

-- The ledgers are append-only, for everyone. Corrections are new rows.
revoke update, delete on journal_entry, posting, points_ledger from hb_system;

-- ---------------------------------------------------------------------------
-- hb_app: public reading
-- ---------------------------------------------------------------------------
-- In policies, calls are written as (select f()) so Postgres evaluates them once per
-- query instead of once per row, and membership is "= any (array)" so it can use an index.
-- Measured on 600,000 orders: see docs/ARCHITECTURE.md, "Performance".

grant select on market, neighborhood to hb_app;
create policy public_read on market for select to hb_app using (true);
create policy public_read on neighborhood for select to hb_app using (true);

-- Roastery: public once active. stripe_account_id is never readable by hb_app.
grant select (id, market_id, slug, name, status, payouts_enabled, pickup_enabled, ships,
              free_shipping_threshold_cents, timezone, created_at, updated_at)
  on roastery to hb_app;
grant update (name, pickup_enabled, ships, free_shipping_threshold_cents, updated_at)
  on roastery to hb_app;
create policy public_read on roastery for select to hb_app
  using (status in ('active', 'paused') or id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_update on roastery for update to hb_app
  using (id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (id = any ((select app_roastery_ids('manager'))::uuid[]));

-- Team list: you see your own memberships and your teammates. Only owners change it.
grant select, insert, update, delete on roastery_member to hb_app;
create policy team_read on roastery_member for select to hb_app
  using (user_id = (select app_user_id()) or roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy owner_insert on roastery_member for insert to hb_app
  with check (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
create policy owner_update on roastery_member for update to hb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));
create policy owner_delete on roastery_member for delete to hb_app
  using (roastery_id = any ((select app_roastery_ids('owner'))::uuid[]));

-- Roast days and pickup hours: visible wherever the roastery is, edited by managers.
grant select, insert, update, delete on roast_schedule, pickup_window to hb_app;
create policy public_read on roast_schedule for select to hb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy manager_write on roast_schedule for all to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));
create policy public_read on pickup_window for select to hb_app
  using (exists (select 1 from roastery r where r.id = roastery_id));
create policy manager_write on pickup_window for all to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

-- Listing: public unless removed. contact_email and source_note are internal and are not
-- in the column list, so hb_app cannot read them at all.
grant select (id, market_id, slug, name, status, roastery_id, website_url, street, city, region,
              postal_code, lat, lng, neighborhood_id, hours, sells_online, pickup_offered,
              free_shipping_threshold_cents, price_low_cents, price_high_cents, roast_note,
              verified_on, verified_by, created_at, updated_at)
  on listing to hb_app;
grant update (name, website_url, street, city, region, postal_code, hours, sells_online,
              pickup_offered, free_shipping_threshold_cents, price_low_cents, price_high_cents,
              roast_note, updated_at)
  on listing to hb_app;
create policy public_read on listing for select to hb_app using (status <> 'removed');
create policy manager_update on listing for update to hb_app
  using (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]));

grant select, insert, update, delete on listing_photo to hb_app;
create policy public_read on listing_photo for select to hb_app
  using (exists (select 1 from listing l where l.id = listing_id));
create policy manager_write on listing_photo for all to hb_app
  using (exists (select 1 from listing l
                 where l.id = listing_id and l.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])))
  with check (exists (select 1 from listing l
                      where l.id = listing_id and l.roastery_id = any ((select app_roastery_ids('manager'))::uuid[])));

-- "Tell me when I can buy here": anyone may add a row; nobody on hb_app can read them back.
grant insert (listing_id, email, marketing_consent) on notify_request to hb_app;
create policy anyone_insert on notify_request for insert to hb_app
  with check (exists (select 1 from listing l where l.id = listing_id));

-- Claims: a signed-in user files one for themselves and sees only their own.
grant select on listing_claim to hb_app;
grant insert (listing_id, user_id, evidence_url) on listing_claim to hb_app;
create policy own_read on listing_claim for select to hb_app using (user_id = (select app_user_id()));
create policy own_insert on listing_claim for insert to hb_app
  with check (user_id = (select app_user_id()));

-- Catalog: published coffees of a visible roastery are public; the team sees and edits all.
grant select, insert, update, delete on product, product_variant to hb_app;
create policy public_read on product for select to hb_app
  using (status = 'published' and exists (select 1 from roastery r where r.id = roastery_id));
create policy team_all on product for all to hb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy public_read on product_variant for select to hb_app
  using (exists (select 1 from product p where p.id = product_id));
create policy team_all on product_variant for all to hb_app
  using (exists (select 1 from product p
                 where p.id = product_id and p.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])))
  with check (exists (select 1 from product p
                      where p.id = product_id and p.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));

grant select on import_job to hb_app;
grant insert (roastery_id, source, source_url, created_by) on import_job to hb_app;
create policy team_read on import_job for select to hb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));
create policy manager_insert on import_job for insert to hb_app
  with check (roastery_id = any ((select app_roastery_ids('manager'))::uuid[]) and created_by = (select app_user_id()));

-- ---------------------------------------------------------------------------
-- hb_app: a customer's own data
-- ---------------------------------------------------------------------------

grant select, insert, update on customer_profile to hb_app;
create policy own_all on customer_profile for all to hb_app
  using (user_id = (select app_user_id()))
  with check (user_id = (select app_user_id()));

grant select on customer_roastery_link to hb_app;
create policy own_read on customer_roastery_link for select to hb_app
  using (user_id = (select app_user_id()));

-- Checkout: yours if you are signed in, or the one your receipt link points at.
-- The card fingerprint and the payment provider's id are not readable by hb_app.
grant select (id, user_id, guest_email, status, currency, total_cents, created_at, paid_at)
  on checkout to hb_app;
create policy own_read on checkout for select to hb_app
  using (user_id = (select app_user_id()) or id = (select app_checkout_id()));

-- Orders: the customer who paid, and the team of the roastery that fulfils it.
-- The team may move an order along; amounts and fees can only be written by hb_system.
grant select (id, checkout_id, roastery_id, user_id, number, status, fulfillment, roast_date, pickup_code,
              ship_to, tracking_number, subtotal_cents, shipping_cents, tax_cents, discount_cents,
              total_cents, acquisition, order_seq, fee_bps, fee_cents, fee_snapshot, promo_snapshot,
              points_earned, created_at, updated_at)
  on orders to hb_app;
grant update (status, roast_date, tracking_number, updated_at) on orders to hb_app;
create policy own_or_team_read on orders for select to hb_app
  using (
    user_id = (select app_user_id())
    or checkout_id = (select app_checkout_id())
    or roastery_id = any ((select app_roastery_ids('staff'))::uuid[])
  );
create policy team_update on orders for update to hb_app
  using (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]))
  with check (roastery_id = any ((select app_roastery_ids('staff'))::uuid[]));

grant select on order_item to hb_app;
create policy via_order on order_item for select to hb_app
  using (exists (select 1 from orders o where o.id = order_id));

grant select on points_ledger to hb_app;
create policy own_read on points_ledger for select to hb_app
  using (user_id = (select app_user_id()));

-- ---------------------------------------------------------------------------
-- hb_app gets nothing on: fee_plan, fee_rule, roastery_fee_assignment, promo_rule,
-- points_policy, promo_redemption, order_access_token, outbound_click_daily, account,
-- journal_entry, posting. Those are read and written only by hb_system.
-- ---------------------------------------------------------------------------
