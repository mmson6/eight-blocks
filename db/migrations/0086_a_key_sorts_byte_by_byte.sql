-- 0086_a_key_sorts_byte_by_byte.sql
-- "phone:…#1" has to lie between "phone:…#" and "phone:…$": so a notice is found again when somebody has taken care of it (`over` in
-- packages/backend/src/mail/team-room.ts). A database that sorts like a dictionary puts it behind both, and then the notice stays on every
-- phone. That is the usual order of PostgreSQL in Docker and at Amazon (`en_US.utf8`). At Neon it is byte by byte. Only programs write and read
-- a key, so it is byte by byte everywhere.
alter table message_sent alter column dedupe_key type text collate "C";
