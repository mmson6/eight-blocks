-- 0039_one_word.sql
-- One word from the tap to the email (docs/PRINCIPLES.md, part 5). Every request has a word of its own. It stands in each line of the
-- log, on the message that a change puts in line, and on the email that comes of it. When a customer writes "I got no mail", one
-- search shows where it stopped. Every transaction says its word (`withActor`), so no writer has to think of it.
alter table outbox add column trace text default nullif(current_setting('app.trace', true), '');
alter table message_sent add column trace text default nullif(current_setting('app.trace', true), '');
-- Kept as long as the row it stands on (docs/JOBS_AND_MESSAGES.md, part 5). It is chance, and says nothing about anybody.
