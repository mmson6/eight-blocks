-- 0054_nobody_who_is_gone.sql
-- Somebody deletes their account, or two accounts become one, and in the same moment another window of theirs begins a checkout or saves an
-- address. That row then belonged to nobody: no page showed it, and nothing ever forgot the name in it. From now on the database refuses a row
-- for an account that is not there, and an account with such a row does not go. Whoever comes second begins again from the start and sees it
-- (`unit.ts`). Not here: what stays for the books and names nobody (`points_ledger`), and what follows an order (`orders`, `promo_redemption`,
-- `taste_answer`).
do $$
declare
  t text;
begin
  foreach t in array array[
    'brew_log', 'calendar_feed', 'checkout', 'customer_profile', 'customer_roastery_link', 'device', 'email_change', 'invite_code',
    'message_preference', 'regular_message', 'roastery_alert', 'roastery_follow', 'roastery_member', 'saved_address', 'shelf_bag',
    'stripe_customer', 'subscription', 'support_thread', 'taste_profile'] loop
    execute format('alter table %I add constraint %I foreign key (user_id) references auth_user (id)', t, t || '_person');
  end loop;
end $$;
