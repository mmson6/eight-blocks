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
