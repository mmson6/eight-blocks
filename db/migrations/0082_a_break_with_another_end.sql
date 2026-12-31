-- A break can end on another day than somebody had said, and without ending it first: people who wait would read that the shop is back. It keeps the
-- moment in which it began, and "Still paused?" counts from the last change.
alter table roastery add column pause_changed_at timestamptz;
