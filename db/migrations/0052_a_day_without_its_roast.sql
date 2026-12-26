-- 0052_a_day_without_its_roast.sql
-- A roast that does not happen stays as a row when an order still points at it, even one that was cancelled. When the hours changed, empty
-- roasts were made anew, and such a day got none, without a word. And a roast that had moved came back on its old day in the next night.
-- Now each says why it is off.
--   called_off:  the shop said no. The day stays empty, unless the shop adds a roast by hand.
--   moved:       it is on another day, or its bags went into another roast. The same.
--   not_planned: the shop closed for some days, or its plan was another one. When the plan has this day (again), the roast is there again.
alter table roast add column off_because text check (off_because in ('called_off', 'moved', 'not_planned'));
update roast set off_because = 'called_off' where status = 'cancelled';
alter table roast add constraint roast_is_off_for_a_reason check ((status = 'cancelled') = (off_because is not null));
