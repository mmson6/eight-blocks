-- The app: the shelf (App group 6), the phone that shows our notices (1.12, 8.17), and what we told somebody there (2.7).

-- What somebody bought here is on their shelf by itself, and nothing is written for it. A row begins when they touch the shelf, or
-- when they put a bag from somewhere else on it. `cups_left` is what was in the bag on the morning of `counted_on`. What is in it
-- today, and until when it lasts, is worked out when somebody looks (packages/core/src/shelf/bag.ts), so no job counts at night.
alter table shelf_bag
  drop column runs_out_on,
  drop constraint shelf_bag_state_check,
  add constraint shelf_bag_state_check
    check (state in ('open', 'frozen', 'finished', 'given_away', 'taken_off')),
  add column counted_on  date not null,
  add column frozen_on   date,
  add column frozen_days integer not null default 0 check (frozen_days >= 0),
  add constraint frozen_since check ((state = 'frozen') = (frozen_on is not null)),
  add constraint bought_is_a_coffee check (order_item_id is null or product_id is not null);
-- One line of an order is one bag here. The coffees of a set are one bag each.
create unique index shelf_bag_bought_idx on shelf_bag (order_item_id, product_id) where order_item_id is not null;

-- How it was goes into the grind of the next time, and how much coffee it was comes off the bag. Nobody asks for the rest.
alter table brew_log
  drop column water_g,
  drop column seconds,
  drop column note,
  add constraint brew_log_method_check
    check (method in ('pour_over', 'espresso', 'french_press', 'cold_brew', 'v60', 'chemex', 'aeropress', 'drip'));
create index brew_log_user_idx on brew_log (user_id, created_at desc);

-- A phone that may show our notices. It goes with its sign-in, so "Sign out everywhere else" ends its notices, too.
alter table device
  drop column live_activity_token,
  drop column app_version,
  drop column push_allowed,
  alter column user_id set not null,
  alter column push_token set not null,
  add column session_id text not null unique references auth_session (id) on delete cascade;

-- "Roasted, ready, delivered" can be switched off on the phone. The emails about an order cannot.
alter table message_preference drop constraint message_preference_topic_check;
alter table message_preference add constraint message_preference_topic_check
  check (topic in ('orders', 'roast_days', 'new_coffee', 'openings', 'one_question', 'runs_out', 'at_its_best',
                   'offers'));

create table notice (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references auth_user (id) on delete cascade,
  -- The same key twice is one notice.
  key         text not null,
  kind        text not null,
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null check (char_length(body) <= 300),
  -- The address of its page, as on the website: "/orders/EB-1042".
  opens       text not null check (opens ~ '^/' and char_length(opens) <= 300),
  -- Its bag stands beside it.
  product_id  uuid references product (id) on delete set null,
  created_at  timestamptz not null,
  unique (user_id, key)
);
create index notice_user_idx on notice (user_id, created_at desc);
create index notice_old_idx on notice (created_at);
create index notice_product_idx on notice (product_id) where product_id is not null;

alter table notice enable row level security;
grant select, insert, update, delete on notice to eb_system;
create policy system_all on notice for all to eb_system using (true) with check (true);
grant select on notice to eb_app;
create policy own_read on notice for select to eb_app using (user_id = (select app_user_id()));

-- Two accounts become one: what we told somebody comes along. A phone does not, because its sign-in ends (0037 has the rest).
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
    -- What we told both of them stands there once.
    delete from notice f where f.user_id = p_from
      and exists (select 1 from notice x where x.user_id = p_to and x.key = f.key);
    delete from roastery_member f where f.user_id = p_from
      and exists (select 1 from roastery_member x where x.user_id = p_to and x.roastery_id = f.roastery_id);
    delete from company_member f where f.user_id = p_from
      and exists (select 1 from company_member x where x.user_id = p_to and x.company_id = f.company_id);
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
    -- Friends who came through the word that goes belong to the one that stays.
    update invite_use i set code = x.code from invite_code f, invite_code x
      where f.user_id = p_from and x.user_id = p_to and i.code = f.code;
    foreach t in array array['customer_profile', 'taste_profile', 'stripe_customer', 'invite_code'] loop
      execute format('delete from %I where user_id = $1 and exists (select 1 from %I where user_id = $2)', t, t)
        using p_from, p_to;
    end loop;
    update saved_address set is_default = false where user_id = p_from
      and exists (select 1 from saved_address where user_id = p_to);

    -- orders.user_id follows its checkout by itself.
    foreach t in array array[
      'account_stop', 'auth_account', 'auth_passkey', 'brew_log', 'calendar_feed', 'checkout', 'company_member',
      'customer_profile', 'customer_roastery_link', 'device', 'invite_code', 'listing_claim', 'message_preference', 'notice',
      'points_ledger', 'promo_redemption', 'regular_message', 'roastery_alert', 'roastery_follow', 'roastery_member',
      'saved_address', 'shelf_bag', 'stripe_customer', 'subscription', 'support_thread', 'taste_answer', 'taste_profile'] loop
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
