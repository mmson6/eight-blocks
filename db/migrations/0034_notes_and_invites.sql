-- 0034_notes_and_invites.sql
-- Version 1.2 for customers: what they thought of a coffee, and bringing a friend (Web 12.8 and 12.10).

-- One person has one opinion about a coffee, however many bags it was. Under five of them a shop could guess who said what, and
-- five bags of one person are still one person.
create or replace function app_taste_totals(shop uuid)
  returns table (product_id uuid, answers integer, again integer, too_sour integer, too_bitter integer,
                 too_dark integer, too_light integer, tasted_old integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    with said as (
      select distinct on (a.product_id, who.person) a.product_id, a.again, a.because
      from taste_answer a
      join order_item i on i.id = a.order_item_id
      join orders o on o.id = i.order_id
      join checkout c on c.id = o.checkout_id
      cross join lateral (select coalesce(a.user_id, lower(c.guest_email::text), a.order_item_id::text)) as who (person)
      where a.roastery_id = shop
      order by a.product_id, who.person, a.answered_at desc
    )
    select s.product_id, count(*)::int, count(*) filter (where s.again)::int,
           count(*) filter (where s.because = 'too_sour')::int, count(*) filter (where s.because = 'too_bitter')::int,
           count(*) filter (where s.because = 'too_dark')::int, count(*) filter (where s.because = 'too_light')::int,
           count(*) filter (where s.because = 'tasted_old')::int
    from said s
    where shop = any (app_roastery_ids('staff')) or app_may_count(shop)
    group by s.product_id
    having count(*) >= 5
  $$;
create index taste_answer_person_idx on taste_answer (user_id, product_id) where user_id is not null;

-- Both get points when the friend has the first coffee. How many is a rule like the others (Web 10.14). 0: nobody can invite.
alter table points_policy add column for_a_friend integer not null default 150 check (for_a_friend between 0 and 1000);
alter table points_policy alter column for_a_friend drop default;
alter table points_ledger drop constraint points_ledger_reason_check;
alter table points_ledger add constraint points_ledger_reason_check
  check (reason in ('earn', 'redeem', 'expire', 'adjust', 'take_back', 'give_back',
                    'invite',     -- a friend came through their link
                    'invited'));  -- they came through the link of a friend

-- The word of a link: eightblocks.market/hi/dana.
alter table invite_code add constraint a_short_word check (code ~ '^[a-z][a-z0-9]{1,29}$');
-- What counts is the first payment of somebody new, with an account or without one. (Nobody has used the old table.)
drop table invite_use;
create table invite_use (
  checkout_id    uuid primary key references checkout (id) on delete cascade,
  code           text references invite_code (code) on delete set null on update cascade,
  -- As the rule was on that day. The one who sent the link may have brought enough friends for this year.
  for_friend     integer not null check (for_friend > 0),
  for_sender     integer not null check (for_sender >= 0),
  made_at        timestamptz not null,
  sender_got_at  timestamptz,
  friend_got_at  timestamptz       -- needs an account, and it may come later than the coffee
);
create index invite_use_code_idx on invite_use (code, made_at);
create index invite_use_open_idx on invite_use (made_at) where sender_got_at is null or friend_got_at is null;
alter table invite_use enable row level security;
grant select, insert, update, delete on invite_use to eb_system;
create policy system_all on invite_use for all to eb_system using (true) with check (true);

-- Two accounts become one (0032). Now with the friends that both have brought.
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

-- The short address of a shop can never be "hi" either.
alter table roastery drop constraint roastery_link_name_is_free;
alter table roastery add constraint roastery_link_name_is_free check (link_name not in (
      'about', 'account', 'admin', 'api', 'app', 'bag', 'blog', 'calendar', 'careers', 'cart', 'checkout',
      'cities', 'city', 'claim', 'claims', 'coffee', 'coffees', 'contact', 'events', 'faq', 'files', 'gift',
      'gifts', 'guide', 'guides', 'hello', 'help', 'eightblocks', 'hi', 'home', 'image', 'images', 'jobs', 'join',
      'learn', 'legal', 'login', 'mail', 'map', 'market', 'markets', 'new', 'news', 'offers', 'office',
      'order', 'orders', 'out', 'partners', 'pay', 'picture', 'pictures', 'points', 'prepared', 'press',
      'privacy', 'quiz', 'receipt', 'refunds', 'rewards', 'roast', 'roaster', 'roasters', 'roasts', 'robots',
      'search', 'security', 'settings', 'shipping', 'shop', 'signin', 'signup', 'sitemap', 'start', 'static',
      'status', 'stop', 'stopped', 'stories', 'subscribe', 'support', 'taste', 'team', 'terms', 'test',
      'today', 'track', 'welcome', 'wholesale', 'www'));
