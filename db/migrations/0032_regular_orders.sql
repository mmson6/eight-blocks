-- 0032_regular_orders.sql
-- Version 1.1: the same coffee every week, every two or every four (Web 12.6 and 12.7, 5.49 to 5.51). The tables are from 0006,
-- and nobody has used them yet. Starting, changing and charging goes through the server only.

-- "Send it regularly" is an ordinary checkout. When it is paid, the regular order begins. From then on each turn has a checkout
-- of its own, made the day before orders close.
alter table subscription
  -- What they say at the counter, or what stands on the box.
  add column name text not null check (char_length(name) between 1 and 100),
  -- The card, as its owner knows it. The card itself lies with the payment company (`payment_method_ref`).
  add column card_brand text not null,
  add column card_last4 text not null check (card_last4 ~ '^[0-9]{4}$'),
  -- A day of its rhythm. Every other one is so many weeks before or after it.
  add column anchor_on date not null,
  -- What they said yes to. A higher price counts from the turn after the one in which we said it.
  add column unit_cents integer not null check (unit_cents > 0),
  add column shipping_cents integer not null default 0 check (shipping_cents >= 0),
  add column paused_because text check (paused_because in ('customer', 'card', 'coffee_gone')),
  add column stopped_because text check (stopped_because in ('customer', 'us', 'shop_left', 'coffee_gone')),
  add constraint paused_says_why check ((status = 'paused') = (paused_because is not null)),
  add constraint only_a_pause_has_a_day check (paused_until is null or status = 'paused'),
  add constraint stopped_says_why check ((status = 'stopped') = (stopped_because is not null and stopped_at is not null));
create index subscription_roastery_idx on subscription (roastery_id) where status <> 'stopped';

alter table subscription_turn
  -- The day of the rhythm. The roast may be on another day: shops move them, and take days off.
  add column planned_on date not null,
  add column roast_id uuid references roast (id) on delete set null,
  -- Eight in the morning of the day before orders close: then we say what will be charged, and ask the bank to set it aside.
  add column tell_at timestamptz,
  add column checkout_id uuid unique references checkout (id) on delete set null,
  -- Each time the bank is asked anew: another card, another coffee, another price.
  add column round integer not null default 0,
  add column because text check (because in (
    'customer', 'card', 'sold_out', 'no_roast', 'roast_full', 'shop_away', 'too_late', 'paused', 'stopped')),
  alter column roast_on drop not null,
  alter column charge_at drop not null,
  drop constraint subscription_turn_subscription_id_roast_on_key,
  drop constraint subscription_turn_status_check;
alter table subscription_turn
  add constraint subscription_turn_status_check check (status in (
    'planned',      -- its day comes
    'set_aside',    -- we said it, and the bank keeps the money ready
    'card_failed',  -- we said it, and the bank said no. Until orders close another card helps
    'charged',      -- paid, and an order like every other one
    'skipped')),
  add constraint a_turn_is_one_day unique (subscription_id, planned_on),
  add constraint skipped_says_why check ((status = 'skipped') = (because is not null)),
  add constraint charged_is_an_order check (status <> 'charged' or order_id is not null),
  add constraint told_has_a_time check (status not in ('set_aside', 'card_failed') or (told_at is not null and charge_at is not null));
-- One turn at a time waits for its day.
create unique index subscription_turn_open_idx on subscription_turn (subscription_id)
  where status in ('planned', 'set_aside', 'card_failed');
create unique index subscription_turn_order_idx on subscription_turn (order_id) where order_id is not null;
create index subscription_turn_roast_idx on subscription_turn (roast_id)
  where status in ('planned', 'set_aside', 'card_failed');
drop index subscription_turn_due_idx;
create index subscription_turn_due_idx on subscription_turn (coalesce(charge_at, tell_at))
  where status in ('planned', 'set_aside', 'card_failed');

-- The person sees their own ones, without the number of the card at the payment company.
grant select (name, card_brand, card_last4, anchor_on, unit_cents, shipping_cents, paused_because, stopped_because)
  on subscription to eb_app;

-- Two accounts become one (0023). Now with what happens to their regular orders.
create or replace function join_accounts(p_from text, p_to text) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    t text;
  begin
    if p_from = p_to or not exists (select 1 from auth_user where id = p_to) then
      raise exception 'join_accounts needs two accounts';
    end if;
    delete from roastery_follow f where f.user_id = p_from
      and exists (select 1 from roastery_follow x where x.user_id = p_to and x.roastery_id = f.roastery_id);
    delete from customer_roastery_link f where f.user_id = p_from
      and exists (select 1 from customer_roastery_link x where x.user_id = p_to and x.roastery_id = f.roastery_id);
    delete from message_preference f where f.user_id = p_from
      and exists (select 1 from message_preference x where x.user_id = p_to and x.channel = f.channel and x.topic = f.topic);
    delete from roastery_alert f where f.user_id = p_from
      and exists (select 1 from roastery_alert x where x.user_id = p_to and x.roastery_id = f.roastery_id and x.topic = f.topic);
    delete from roastery_member f where f.user_id = p_from
      and exists (select 1 from roastery_member x where x.user_id = p_to and x.roastery_id = f.roastery_id);
    -- The first-order discount was used with both. It stays used.
    update promo_redemption f set user_id = null where f.user_id = p_from and f.given_back_at is null
      and exists (select 1 from promo_redemption x where x.user_id = p_to and x.roastery_id = f.roastery_id
                  and x.given_back_at is null);
    -- The same coffee in both: one goes on. A card lies with the number that its account has at the payment company, and only one
    -- of the two numbers stays. So a regular order that comes along waits until somebody picks a card again.
    update subscription f set status = 'stopped', stopped_because = 'us', stopped_at = now(), paused_because = null,
        paused_until = null
      where f.user_id = p_from and f.status <> 'stopped'
      and exists (select 1 from subscription x where x.user_id = p_to and x.status <> 'stopped'
                  and x.product_variant_id = f.product_variant_id and x.grind = f.grind and x.fulfillment = f.fulfillment);
    if exists (select 1 from stripe_customer where user_id = p_to) then
      update subscription set status = 'paused', paused_because = 'card', paused_until = null
        where user_id = p_from and status = 'active';
    end if;
    update subscription_turn t set status = 'skipped', because = 'card'
      where t.status in ('planned', 'set_aside', 'card_failed')
      and exists (select 1 from subscription s where s.id = t.subscription_id and s.user_id = p_from and s.status <> 'active');
    foreach t in array array['customer_profile', 'taste_profile', 'stripe_customer', 'invite_code'] loop
      execute format('delete from %I where user_id = $1 and exists (select 1 from %I where user_id = $2)', t, t)
        using p_from, p_to;
    end loop;
    update saved_address set is_default = false where user_id = p_from
      and exists (select 1 from saved_address where user_id = p_to);

    -- orders.user_id follows its checkout by itself.
    foreach t in array array[
      'account_stop', 'auth_account', 'auth_passkey', 'brew_log', 'calendar_feed', 'checkout', 'customer_profile',
      'customer_roastery_link', 'device', 'invite_code', 'listing_claim', 'message_preference', 'points_ledger',
      'promo_redemption', 'regular_message', 'roastery_alert', 'roastery_follow', 'roastery_member', 'saved_address',
      'shelf_bag', 'stripe_customer', 'subscription', 'support_thread', 'taste_answer', 'taste_profile'] loop
      execute format('update %I set user_id = $2 where user_id = $1', t) using p_from, p_to;
    end loop;
    update order_event set actor_user_id = p_to where actor_user_id = p_from;
    update problem_report set reported_by = p_to where reported_by = p_from;
    update support_message set author_id = p_to where author_id = p_from;
    update support_access set granted_by = p_to where granted_by = p_from;

    delete from auth_session where user_id = p_from;
    delete from email_change where user_id = p_from;
    delete from auth_user where id = p_from;
  end
  $$;
