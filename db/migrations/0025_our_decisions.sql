-- 0025_our_decisions.sql
-- What only one of us decides about a problem (Web 10.5, 10.6, 10.25, 10.27).

-- A stopped roast is over when somebody knows why it happened.
alter table batch_stop add column closed_at timestamptz;
alter table batch_stop add column cause text check (char_length(cause) between 1 and 500);

-- Who read both sides after a shop did not agree, and what came back to it.
alter table problem_report add column shop_settled_by text;
alter table problem_report add column shop_settled_cents integer check (shop_settled_cents >= 0);
grant select (shop_settled_cents) on problem_report to hb_app;
