-- The team and its devices (docs/decisions/0039): the second app, tablets and phones that belong to a shop, "It is me", who hears what on
-- a phone, and what happened in the shop.

-- ---- Two apps ---------------------------------------------------------------------------------------------------------------------

alter table device
  -- Apple and Google know each app by a name of its own, so a notice has to go to the right one.
  add column app text not null default 'customer' check (app in ('customer', 'roaster')),
  -- Nights go by the clock of the phone: an owner also travels.
  add column time_zone text check (char_length(time_zone) <= 60),
  -- A phone that only shows notices is forgotten after sixty days. A week before, it says so once.
  add column warned_at timestamptz;
create index device_roaster_idx on device (user_id) where app = 'roaster';

-- On which days a phone of the team was used in a shop, and "Off today". A row is of no use after its day.
create table device_day (
  device_id    uuid not null references device (id) on delete cascade,
  roastery_id  uuid not null references roastery (id) on delete cascade,
  day          date not null,
  is_off       boolean not null default false,
  primary key (device_id, roastery_id, day)
);
create index device_day_shop_idx on device_day (roastery_id, day);

-- "On vacation": quiet until this day comes. It counts for every shop of this person.
create table on_vacation (
  user_id  text primary key references auth_user (id) on delete cascade,
  until    date not null,
  set_at   timestamptz not null
);

-- A page of the website that was opened from an app (roasters 8.9). It ends together with the sign-in from which it was opened.
alter table auth_session add column opened_from text references auth_session (id) on delete cascade;
create index auth_session_opened_from_idx on auth_session (opened_from) where opened_from is not null;
grant select (opened_from), update (opened_from) on auth_session to eb_system;
create policy system_hang on auth_session for update to eb_system using (true) with check (true);
create table web_link (
  token_hash  text primary key,
  user_id     text not null references auth_user (id) on delete cascade,
  session_id  text not null references auth_session (id) on delete cascade,
  path        text not null check (path ~ '^/' and char_length(path) <= 500),
  -- Opened on a device of the shop: the page ends with "It is me".
  ends_at     timestamptz,
  until       timestamptz not null,
  used_at     timestamptz
);
create index web_link_old_idx on web_link (until);

-- ---- A tablet or a phone that belongs to the shop ---------------------------------------------------------------------------------

-- It is on the team without being a person: it can do what staff can, and nobody writes to it.
alter table roastery_member drop constraint roastery_member_role_check;
alter table roastery_member add constraint roastery_member_role_check
  check (role in ('owner', 'manager', 'staff', 'accountant', 'device'));

create table shop_device (
  id            uuid primary key default gen_random_uuid(),
  -- null: it shows a code, and nobody has said yes yet.
  roastery_id   uuid references roastery (id) on delete cascade,
  user_id       text unique references auth_user (id),
  kind          text not null check (kind in ('tablet', 'phone')),
  platform      text not null check (platform in ('ios', 'android')),
  -- "iPad", "Galaxy Tab A9": what it calls itself.
  model         text not null check (char_length(model) between 1 and 80),
  -- The code on its screen, as letters for whoever types it. It works for ten minutes.
  code          text check (code ~ '^[A-Z0-9]{6}$'),
  code_until    timestamptz,
  -- Only the device that has asked can take the yes.
  secret_hash   text not null,
  asked_at      timestamptz not null,
  added_by      text,
  added_at      timestamptz,
  signed_out_at timestamptz,
  signed_out_by text,
  -- Where it is. null: not said yet, and never for a phone.
  place         text check (place in ('counter', 'roaster', 'packing', 'all')),
  number        smallint not null default 1 check (number > 0),
  -- What it does when somebody is at the counter, and when a ready bag was sold. null: as its place needs it.
  when_here     text check (when_here in ('until_tap', 'once', 'show', 'nothing')),
  when_sold     text not null default 'once' check (when_sold in ('once', 'show', 'nothing')),
  prints_sold   boolean not null default false,
  stays_on      boolean not null default true,
  -- "Quiet for an hour", for a tasting. The ring comes back by itself.
  quiet_until   timestamptz,
  -- What it said last about itself.
  seen_at       timestamptz,
  battery       smallint check (battery between 0 and 100),
  is_charging   boolean,
  version       text check (char_length(version) <= 40),
  -- false: too quiet, or not allowed. `sound_goes_to`: a speaker for music instead of its own.
  can_ring      boolean,
  sound_goes_to text check (char_length(sound_goes_to) <= 80),
  -- It lies behind a cash register that fills the whole screen. A ring comes to it as a notice, and it is not silent.
  is_behind     boolean not null default false,
  told_silent_on date,
  -- "Let it ring now", from the phone of an owner or from our own page.
  ring_asked_at timestamptz,
  -- "It is me": so long it shows what this person may see.
  acts_for      text references auth_user (id) on delete set null,
  acts_until    timestamptz,
  constraint shop_device_was_added check ((roastery_id is null) = (added_at is null) and (roastery_id is null) = (user_id is null)),
  constraint shop_device_acts_for_a_while check ((acts_for is null) or (acts_until is not null)),
  constraint shop_device_phone_has_no_place check (kind = 'tablet' or place is null)
);
create unique index shop_device_code_idx on shop_device (code) where code is not null;
create index shop_device_shop_idx on shop_device (roastery_id) where signed_out_at is null;

-- "Is it you, at the counter?" (roasters 8.15). Three times in ten minutes, not more.
create table its_me (
  id          uuid primary key default gen_random_uuid(),
  device_id   uuid not null references shop_device (id) on delete cascade,
  user_id     text not null references auth_user (id) on delete cascade,
  asked_at    timestamptz not null,
  until       timestamptz not null,
  -- Six numbers by email, for whoever does not have the phone there.
  code_hash   text,
  tries       smallint not null default 0,
  answer      text check (answer in ('yes', 'no')),
  answered_at timestamptz
);
create index its_me_open_idx on its_me (user_id) where answer is null;
create index its_me_device_idx on its_me (device_id, asked_at);

-- The page Today of the website is open in a browser and can ring, or cannot because nobody has clicked on it yet.
create table browser_page (
  session_id   text primary key references auth_session (id) on delete cascade,
  roastery_id  uuid not null references roastery (id) on delete cascade,
  seen_at      timestamptz not null,
  can_ring     boolean not null
);
create index browser_page_shop_idx on browser_page (roastery_id);

-- ---- Who hears what on a phone ----------------------------------------------------------------------------------------------------

-- The ten lines of the app. On the website each alert has a second switch, "On your phone", and it is one of these.
create table phone_alert (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  user_id      text not null references auth_user (id) on delete cascade,
  topic        text not null check (topic in ('here', 'sold', 'question', 'forgotten', 'next_roast', 'new_order', 'happened', 'week',
                                              'money', 'payout')),
  enabled      boolean not null,
  updated_at   timestamptz not null,
  primary key (roastery_id, user_id, topic)
);

-- What happened in the shop (roasters 2.8): what we told the team, and what somebody of them has changed. Who sees a line goes by the role.
create table shop_note (
  id           uuid primary key default gen_random_uuid(),
  roastery_id  uuid not null references roastery (id) on delete cascade,
  key          text not null,
  kind         text not null,
  -- The message it came from, and the ids in it. So we can ask later whether it is still true.
  message      text not null,
  about        jsonb not null default '{}',
  -- counter: whoever hands bags over. leads: owner and manager. one: only this person. It never holds an amount.
  audience     text not null check (audience in ('counter', 'leads', 'owner', 'everybody', 'one')),
  user_id      text references auth_user (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 160),
  body         text not null default '' check (char_length(body) <= 300),
  -- The address of its page, as on the website.
  opens        text not null check (opens ~ '^/' and char_length(opens) <= 300),
  created_at   timestamptz not null,
  -- Somebody has answered it, or it is not true any more: then it leaves the lock screen of everybody.
  ended_at     timestamptz,
  unique (roastery_id, key),
  constraint shop_note_for_one_person check ((audience = 'one') = (user_id is not null))
);
create index shop_note_shop_idx on shop_note (roastery_id, created_at desc);
create index shop_note_open_idx on shop_note (created_at) where ended_at is null;
create index shop_note_old_idx on shop_note (created_at);

-- A tablet has a sign-in and no person behind it. Our server makes it, and never one for somebody.
grant insert on auth_user to eb_system;
create policy system_adds_devices on auth_user for insert to eb_system with check (id like 'device-%' and email like 'device-%@devices.invalid');

-- ---- Who may read and write -------------------------------------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['device_day', 'on_vacation', 'web_link', 'shop_device', 'its_me', 'browser_page', 'phone_alert', 'shop_note'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_system', t);
    execute format('create policy system_all on %I for all to eb_system using (true) with check (true)', t);
  end loop;
end $$;

create or replace function app_roastery_ids(min_role text) returns uuid[]
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select coalesce(array_agg(x.roastery_id), '{}')
    from (
      select m.roastery_id
      from roastery_member m
      where m.user_id = nullif(current_setting('app.user_id', true), '')
        and case min_role
              when 'member'  then true
              -- A tablet of the shop can do what staff can.
              when 'staff'   then m.role in ('owner', 'manager', 'staff', 'device')
              when 'manager' then m.role in ('owner', 'manager')
              when 'owner'   then m.role = 'owner'
              when 'numbers' then m.role in ('owner', 'manager', 'accountant')
              when 'review'  then m.role in ('owner', 'manager', 'accountant') or m.sees_review
              else false
            end
      union
      -- Our own people, for as long as the owner lets them, and only to look.
      select s.roastery_id
      from support_access s
      where min_role in ('numbers', 'review')
        and s.roastery_id = nullif(current_setting('app.support_roastery_id', true), '')::uuid
        and s.revoked_at is null
        and now() < s.until_at
      union
      -- Our own people again: a shop that we type in, until its owner presses the button in our email. Never its numbers,
      -- and nothing that only an owner does.
      select p.roastery_id
      from prepared_shop p
      where min_role in ('member', 'staff', 'manager')
        and p.opened_at is null
        and exists (select 1 from auth_user u join our_staff o on o.email = u.email::citext and o.removed_at is null
                    where u.id = nullif(current_setting('app.user_id', true), ''))
    ) x
  $$;

-- Whoever leaves the team takes everything along that was theirs in this shop.
create or replace function member_leaves() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
begin
  delete from roastery_alert where roastery_id = old.roastery_id and user_id = old.user_id;
  delete from phone_alert where roastery_id = old.roastery_id and user_id = old.user_id;
  delete from calendar_feed where roastery_id = old.roastery_id and user_id = old.user_id;
  delete from device_day d using device x
    where d.roastery_id = old.roastery_id and x.id = d.device_id and x.user_id = old.user_id;
  update shop_device set acts_for = null, acts_until = null where roastery_id = old.roastery_id and acts_for = old.user_id;
  return old;
end $$;

-- Two accounts of one person become one (0023, 0064): what a team has set for its phones comes along, too.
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
    delete from phone_alert f where f.user_id = p_from
      and exists (select 1 from phone_alert x where x.user_id = p_to and x.roastery_id = f.roastery_id and x.topic = f.topic);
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
    foreach t in array array['customer_profile', 'taste_profile', 'stripe_customer', 'invite_code', 'on_vacation'] loop
      execute format('delete from %I where user_id = $1 and exists (select 1 from %I where user_id = $2)', t, t)
        using p_from, p_to;
    end loop;
    update saved_address set is_default = false where user_id = p_from
      and exists (select 1 from saved_address where user_id = p_to);

    -- orders.user_id follows its checkout by itself.
    foreach t in array array[
      'account_stop', 'auth_account', 'auth_passkey', 'brew_log', 'calendar_feed', 'checkout', 'company_member',
      'customer_profile', 'customer_roastery_link', 'device', 'invite_code', 'listing_claim', 'message_preference', 'notice',
      'on_vacation', 'phone_alert', 'shop_note',
      'points_ledger', 'promo_redemption', 'regular_message', 'roastery_alert', 'roastery_follow', 'roastery_member',
      'saved_address', 'shelf_bag', 'stripe_customer', 'subscription', 'support_thread', 'taste_answer', 'taste_profile'] loop
      execute format('update %I set user_id = $2 where user_id = $1', t) using p_from, p_to;
    end loop;
    update shop_device set acts_for = p_to where acts_for = p_from;
    update order_event set actor_user_id = p_to where actor_user_id = p_from;
    update problem_report set reported_by = p_to where reported_by = p_from;
    update support_message set author_id = p_to where author_id = p_from;
    update support_access set granted_by = p_to where granted_by = p_from;

    delete from auth_session where user_id = p_from;
    delete from email_change where user_id = p_from;
    delete from auth_user where id = p_from;
  end
  $$;

-- "/pickup" is the page of a friend who picks up, and "/tablet" lets a tablet in. So neither is the short address of a shop.
alter table roastery drop constraint roastery_link_name_is_free;
alter table roastery add constraint roastery_link_name_is_free check (link_name not in (
      'about', 'account', 'admin', 'api', 'app', 'bag', 'blog', 'business', 'calendar', 'careers', 'cart',
      'checkout', 'cities', 'city', 'claim', 'claims', 'coffee', 'coffees', 'connected', 'contact',
      'eightblocks', 'events', 'faq', 'files', 'gallery', 'gift', 'gifts', 'guide', 'guides', 'hello', 'help',
      'hi', 'home', 'image', 'images', 'jobs', 'join', 'learn', 'legal', 'login', 'mail', 'map', 'market',
      'markets', 'new', 'news', 'offers', 'office', 'order', 'orders', 'out', 'partners', 'pay', 'pickup',
      'picture', 'pictures', 'points', 'prepared', 'press', 'privacy', 'quiz', 'receipt', 'refunds', 'rewards',
      'roast', 'roaster', 'roasters', 'roasts', 'robots', 'search', 'security', 'settings', 'shipping', 'shop',
      'signin', 'signup', 'sitemap', 'start', 'static', 'status', 'stop', 'stopped', 'stories', 'subscribe',
      'support', 'tablet', 'taste', 'team', 'terms', 'test', 'today', 'track', 'welcome', 'wholesale', 'www'));
