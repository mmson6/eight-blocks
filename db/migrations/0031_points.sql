-- 0031_points.sql
-- Version 1.1: customers see their points and pay with them (Web 12.1, 12.2, 10.14, 5.52). The tables are from 0001 and 0006.

-- Points that somebody is paying with right now. Another window cannot spend them as well, and when nothing was paid in the
-- end, they are free again with the checkout.
alter table checkout add column points_held integer not null default 0 check (points_held >= 0);
alter table checkout add constraint only_an_account_has_points check (points_held = 0 or user_id is not null);
create index checkout_points_held_idx on checkout (user_id) where points_held > 0 and status = 'open';

-- A rule that has counted stays as it was: an order keeps the numbers of its day. Another one is a row of its own that begins
-- on its first day. A point is always worth whole cents, or somebody would lose half a cent somewhere.
alter table points_policy
  add column decided_by text,
  add column decided_at timestamptz not null default now(),
  add constraint a_point_is_whole_cents check (points_per_dollar_redeemed in (100, 50, 25, 20, 10)),
  add constraint points_end_some_day check (expiry_months between 6 and 60);

-- Nobody spends points twice, not even in the same second. What a checkout held while the bank was asked is promised: the card
-- has paid already when these rows are written. A refund may have taken points away in that minute, and then the balance goes
-- below zero until the next ones arrive.
create or replace function points_are_there() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare held integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('points ' || new.user_id, 0));
  select c.points_held into held
    from orders o join checkout c on c.id = o.checkout_id where o.id = new.order_id;
  if coalesce(held, 0) >= -new.delta then
    return new;
  end if;
  if (select coalesce(sum(l.delta), 0) from points_ledger l where l.user_id = new.user_id) + new.delta < 0 then
    raise exception 'Not enough points' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- What one of us wrote beside points that were added by hand.
alter table points_ledger add column note text check (char_length(note) <= 200);

-- The points of an order are looked at once, ten minutes after somebody has the coffee. Also when none of them are left,
-- because the money for the bags went back before.
alter table orders add column points_arrived_at timestamptz;
create index orders_points_to_come_idx on orders (fulfilled_at)
  where status = 'fulfilled' and points_earned > 0 and points_arrived_at is null and not is_test;

-- "184 points run out on May 15": stopped in the email itself, like every other one that is not about an order.
alter table email_off drop constraint email_off_topic_check;
alter table email_off add constraint email_off_topic_check check (topic in (
  'roast_days', 'new_coffee', 'openings', 'one_question', 'tell_me_when', 'offers', 'listing_report', 'from_roaster', 'points',
  'everything'));
