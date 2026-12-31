-- 0078_a_roast_waits_for_the_door.sql
-- A shop says once at what hour its roasts are ready. On a single day its door can stay closed, or open later (`other_day`), and then nobody can come for
-- them. So the roast is ready at the next hour at which somebody can. The hour that was planned stays written down, for the case that the door is open
-- after all.
alter table roast add column pickup_was timestamptz;
comment on column roast.pickup_was is
  'The planned hour, as long as the door is closed at it and `pickup_from` is a later one. Null: as planned.';
