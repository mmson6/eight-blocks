-- 0062_how_a_coffee_looks.sql
-- In the app every coffee stands on a field of its own color, with its bag cut out of the picture (docs/decisions/0030).
alter table product
  -- Null: the color follows from what it tastes of (`colorOf`). A word that this list does not have needs a migration, because an app
  -- that does not know it shows a plain field.
  add column color text check (color in (
    'raspberry','currant','plum','rust','peach','blossom','mango','honey','straw','lemon','lime','sage',
    'caramel','hazelnut','cinnamon','cocoa','chocolate','smoke'));

alter table product_photo
  -- The bag alone, on nothing. Null: not cut out yet, or it cannot be, and then a drawn bag stands there.
  add column cut_key text,
  add column cut_tried boolean not null default false,
  add constraint product_photo_cut_was_tried check (cut_key is null or cut_tried);
create index product_photo_to_cut on product_photo (id) where not cut_tried;
