-- A photo was missing, or a tip had to be tried first, and nobody came back to it within a week. The shop has never heard of such a report,
-- so it hears nothing of its end either.
alter table problem_report drop constraint problem_report_closed_because_check;
alter table problem_report add constraint problem_report_closed_because_check
  check (closed_because in ('turned_up', 'no_answer', 'nothing_wrong', 'unfinished'));
