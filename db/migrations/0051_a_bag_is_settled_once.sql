-- 0051_a_bag_is_settled_once.sql
-- A coffee went wrong, and its customer got a new bag for it. Later the rest of the same order was late, or its roast was stopped, and the
-- money for the whole order went back, also for the coffee whose new bag was on its way. Each bag knows now what its customer has got
-- for it, and whoever has got something has nothing more to choose.
alter table order_item
  -- In a new bag: the line it came for.
  add column instead_of_id uuid references order_item (id),
  -- So many of these bags went back as money.
  add column money_back_bags integer not null default 0,
  add constraint order_item_money_once check (money_back_bags between 0 and quantity);
create index order_item_instead_of_idx on order_item (instead_of_id) where instead_of_id is not null;

-- "settled": a bag of a stopped roast whose customer had their money, or a new bag, before. They still have to hear about it.
alter table batch_stop_order drop constraint batch_stop_order_choice_check;
alter table batch_stop_order add constraint batch_stop_order_choice_check check (choice in ('new_bag', 'refund', 'settled'));
