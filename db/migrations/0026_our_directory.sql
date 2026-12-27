-- 0026_our_directory.sql
-- The desk behind the directory (Web 10.9 to 10.12).

-- draft: collected from a list, and nobody has compared it with their website yet. Not public.
alter table listing drop constraint listing_status_check;
alter table listing add constraint listing_status_check
  check (status in ('draft', 'public_info', 'roastery_confirmed', 'orderable', 'removed'));
drop policy public_read on listing;
create policy public_read on listing for select to eb_app using (status not in ('draft', 'removed'));

-- A page that was taken down stays on a private list, so that nobody adds it again by mistake (5.40).
alter table listing add column removed_at timestamptz;
alter table listing add column removed_by text;
alter table listing add column removed_because text check (char_length(removed_because) <= 500);
update listing set removed_at = updated_at where status = 'removed';
alter table listing add constraint listing_removed_has_a_day check ((status = 'removed') = (removed_at is not null));
-- For us: what is missing, or what somebody said on the phone.
alter table listing add column our_note text check (char_length(our_note) <= 1000);
alter table listing add constraint listing_draft_is_nobodys check (status <> 'draft' or roastery_id is null);

alter table page_change add column decided_by text;
alter table listing_suggestion add column handled_by text;
