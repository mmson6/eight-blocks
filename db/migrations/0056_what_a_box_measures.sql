-- 0056_what_a_box_measures.sql
-- Since July 12, 2026 the mail takes no commercial label without length, width and height, and a wrong size will cost $3.00 a box
-- (https://www.govinfo.gov/content/pkg/FR-2026-03-31/html/2026-06223.htm). A shop measures its boxes once (Web 7.12), and each label says
-- what it was bought for.
create table shop_box (
  roastery_id  uuid not null references roastery (id) on delete cascade,
  up_to_grams  integer not null check (up_to_grams > 0),   -- the box for so much coffee (USUAL_BOXES in core)
  length_in    numeric(4,1) not null,
  width_in     numeric(4,1) not null,
  height_in    numeric(4,1) not null,
  typed_by     text references auth_user (id) on delete set null,
  typed_at     timestamptz not null,
  primary key (roastery_id, up_to_grams),
  constraint shop_box_longest_first check (length_in >= width_in and width_in >= height_in and height_in > 0)
);
alter table shop_box enable row level security;
grant select, insert, update, delete on shop_box to hb_system;
create policy system_all on shop_box for all to hb_system using (true) with check (true);
-- A price for a box is asked in the name of whoever buys.
grant select on shop_box to hb_app;
create policy public_read on shop_box for select to hb_app using (exists (select 1 from roastery r where r.id = roastery_id));

alter table shipment
  add column length_in numeric(4,1),
  add column width_in  numeric(4,1),
  add column height_in numeric(4,1),
  add column heard_at  timestamptz;      -- when we last knew how it stands: their news, or our own question after a silent day

-- label_ref is now there before the label is bought: the label service has the box, and nothing is paid yet. Asked again after a silence
-- it looks at this one first, so nobody buys two. A label is there when it has a tracking number.
alter table shipment drop constraint shipment_has_its_label;
alter table shipment add constraint shipment_has_its_label
  check (status in ('buying', 'cancelled') or (label_ref is not null and tracking_number is not null));
