-- 0022_old_papers.sql
-- What a shop told us about its own business goes, too, when its time is over (docs/JOBS_AND_MESSAGES.md, part 5). Our own
-- code has no right on these tables, and the job of the numbers may read amounts but no names. So the database does it,
-- and says only how many there were.
create function forget_old_papers(today date, at timestamptz) returns integer
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    papers integer;
    letters integer;
    people integer;
  begin
    -- Receipts, seven years for the tax office.
    with gone as (delete from receipt where keep_until < today returning file_key),
         told as (insert into outbox (kind, payload, available_at)
                  select 'remove_files', jsonb_build_object('keys', file_key), at from gone returning 1)
    select count(*) into papers from told;
    -- What a shop wrote to somebody. The limits of 30 and 90 days count these rows, nothing older.
    delete from regular_message where sent_at < at - interval '24 months';
    get diagnostics letters = row_count;
    -- The customers a shop told us about, once it has left.
    delete from own_customer c using roastery r where r.id = c.roastery_id and r.status = 'offboarded';
    get diagnostics people = row_count;
    return papers + letters + people;
  end
  $$;
revoke all on function forget_old_papers(date, timestamptz) from public;
grant execute on function forget_old_papers(date, timestamptz) to eb_numbers;
