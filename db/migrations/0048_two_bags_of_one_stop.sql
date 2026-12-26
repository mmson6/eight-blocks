-- A bag was torn, and the shop handed out another one of the same roast. Then that roast is stopped: the first bag and the second one are
-- both from it, and each gets a new one. Both new ones hang on the order that was paid, and the index refused the second.
-- Pressed twice still makes one bag: the choice stands once for each order (`batch_stop_order`), and the order is held while we look.
drop index orders_new_bag_for_stop_idx;
create index orders_new_bag_for_stop_idx on orders (replaces_stop_id) where replaces_stop_id is not null;
