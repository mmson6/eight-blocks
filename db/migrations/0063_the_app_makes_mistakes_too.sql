-- What stops in the app on a phone, told by the app itself. Beside the browser, and heard the same way: only when it happens on several.
alter table mistake drop constraint mistake_side_check;
alter table mistake add constraint mistake_side_check
  check (side in ('api', 'worker', 'website', 'browser', 'app'));
