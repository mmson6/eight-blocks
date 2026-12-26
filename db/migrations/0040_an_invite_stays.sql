-- "Send again" and "Take it back" (Web 9.4). The invite before stays as a row that opens nothing. So whoever has the old link reads
-- that it has ended, "Take it back" also reaches the one that was sent a second ago, and the limit of a day counts all of them:
-- "invite, take back, invite" does not write to strangers in our name without an end.
alter table staff_invite add column taken_back_at timestamptz;
grant select (taken_back_at) on staff_invite to hb_app;
