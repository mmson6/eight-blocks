-- A shop can stop shipping, or close its counter. A regular order that came by mail was then made ready for pickup, and charged, without a word. Now it
-- waits like one whose coffee is over, and its owner reads why (docs/FLOWS.md, part 37).
alter table subscription drop constraint subscription_paused_because_check;
alter table subscription add constraint subscription_paused_because_check
  check (paused_because in ('customer', 'card', 'coffee_gone', 'way_gone'));
