-- 0028_prepared_shops.sql
-- We visit a roastery, type its shop in at the counter, and send its owner one button (Web 10.23, 5.56, 6.20).
-- Nothing of it is public before the owner says so, and we never sign for anybody.

-- prepared: what we typed for a page. The pages of the shop work on this copy, and the public page stays as it is.
alter table listing drop constraint listing_status_check;
alter table listing add constraint listing_status_check
  check (status in ('draft', 'prepared', 'public_info', 'roastery_confirmed', 'orderable', 'removed'));
alter table listing add constraint listing_prepared_has_a_shop
  check (status <> 'prepared' or roastery_id is not null);
drop policy public_read on listing;
create policy public_read on listing for select to eb_app
  using (status not in ('draft', 'removed', 'prepared')
         or (status = 'prepared' and roastery_id = any ((select app_roastery_ids('member'))::uuid[])));

-- The link in the email is signed, so nothing of it stands here. `opened_at`: its owner pressed the button.
-- `finished_at`: the owner said "keep it" or signed, and the page is public with what stands in it.
alter table prepared_shop drop column token_hash;
alter table prepared_shop add column listing_id uuid not null references listing (id) on delete cascade;
alter table prepared_shop add column person_name text check (char_length(person_name) between 1 and 80);
alter table prepared_shop add column sends int2 not null default 0;
alter table prepared_shop add constraint prepared_shop_is_sent_to_somebody
  check (sent_at is null or (sent_to is not null and person_name is not null));
alter table prepared_shop add constraint prepared_shop_is_opened_first
  check (finished_at is null or opened_at is not null);
create unique index prepared_shop_open_idx on prepared_shop (listing_id) where finished_at is null;
create index prepared_shop_waits_idx on prepared_shop (roastery_id) where opened_at is null;

-- Whose a page is: the shop it belongs to, or one that we typed in and whose owner is looking through it.
create function shop_of_page(page uuid) returns uuid
  language sql stable
  set search_path = public, pg_temp
  as $$
    select coalesce(l.roastery_id,
                    (select p.roastery_id from prepared_shop p
                     where p.listing_id = l.id and p.opened_at is not null and p.finished_at is null))
    from listing l where l.id = page
  $$;
revoke execute on function shop_of_page(uuid) from public;
grant execute on function shop_of_page(uuid) to eb_system;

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
              when 'staff'   then m.role in ('owner', 'manager', 'staff')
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
