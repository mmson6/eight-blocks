-- 0023_our_pages.sql
-- Our own pages (Web group 10).

-- "After the code, we ask for your passkey" (Web 10.18). A session remembers when it was proven with one. Our doors want it
-- on the same day, so a mailbox that somebody else reads opens nothing of ours.
alter table auth_session add column with_passkey_at timestamptz;

-- Who changed what (Web 10.17): one word for the kind of change, and why. The page makes the sentence.
alter table audit_log add column because text check (char_length(because) <= 500);
create index audit_log_newest_idx on audit_log (id desc);

-- A concern and a report about a page end with a word of ours.
alter table concern_report add column handled_by text;
alter table concern_report add column outcome text check (char_length(outcome) <= 500);   -- for us
alter table concern_report add column answer text check (char_length(answer) <= 4000);    -- for whoever wrote
alter table listing_report add column handled_by text;
alter table listing_report add column answer text check (char_length(answer) <= 4000);

-- Who sent a claim to the mail, and who closed a stopped batch.
alter table carrier_claim add column sent_by text;
alter table batch_stop add column closed_by text;

-- A short name for each plan. What it takes stands in its rules, and the page reads them (Web 10.13).
update fee_plan set name = case code when 'standard' then 'Standard' when 'partner' then 'Early partner'
  when 'friend_trial' then 'Trial, free' else name end;

-- Two accounts of one person become one (Web 10.20). It touches every table with a person in it, also those that our own code
-- may not read, so the database does it. Where both have a row and only one can stay, the account that stays keeps its own.
-- A test looks for tables with a person that are not named here.
create function join_accounts(p_from text, p_to text) returns void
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
    foreach t in array array['customer_profile', 'taste_profile', 'stripe_customer', 'invite_code'] loop
      execute format('delete from %I where user_id = $1 and exists (select 1 from %I where user_id = $2)', t, t)
        using p_from, p_to;
    end loop;
    -- The first-order discount was used with both. It stays used.
    update promo_redemption f set user_id = null where f.user_id = p_from and f.given_back_at is null
      and exists (select 1 from promo_redemption x where x.user_id = p_to and x.roastery_id = f.roastery_id
                  and x.given_back_at is null);
    update subscription f set status = 'stopped' where f.user_id = p_from and f.status <> 'stopped'
      and exists (select 1 from subscription x where x.user_id = p_to and x.status <> 'stopped'
                  and x.product_variant_id = f.product_variant_id and x.grind = f.grind and x.fulfillment = f.fulfillment);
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
revoke all on function join_accounts(text, text) from public;
grant execute on function join_accounts(text, text) to eb_system;
