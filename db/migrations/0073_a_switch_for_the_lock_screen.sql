-- The order on the lock screen has a switch of its own (App 8.17). It names a shop and a person, and not everybody wants that where others can read
-- it. News about an order stay on without it.
alter table message_preference drop constraint message_preference_topic_check;
alter table message_preference add constraint message_preference_topic_check
  check (topic in ('orders', 'lock_screen', 'roast_days', 'new_coffee', 'openings', 'one_question', 'runs_out',
                   'at_its_best', 'offers'));

-- 'unwanted': somebody has switched it off while it stood there. It comes back if they switch it on again on the same day.
alter table live_order drop constraint live_order_ended_how_check;
alter table live_order add constraint live_order_ended_how_check
  check (ended_how in ('not_today', 'done', 'day_over', 'stopped', 'gone', 'unwanted'));
