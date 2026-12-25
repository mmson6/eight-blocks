-- 0009_sign_in.sql
-- Who is signed in. These tables belong to the sign-in library (Better Auth, packages/adapters/src/auth).
-- Everything else in the database only knows the text of a user id.
--
-- They have a role of their own, hb_auth. The API's login holds it all the time, because the library
-- opens its own transactions. Customers, shops and our own trusted code (hb_app, hb_system) can never read
-- a session, a code or a token: a fault in one of our queries cannot sign anybody in.

do $$
begin
  create role hb_auth nologin;
exception when duplicate_object or unique_violation then null;
end $$;
grant usage on schema public to hb_auth;

create table auth_user (
  id              text primary key,
  name            text not null default '',
  email           text not null unique check (email = lower(email)),
  email_verified  boolean not null default false,
  image           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table auth_session (
  id          text primary key,
  token       text not null unique,
  user_id     text not null references auth_user (id) on delete cascade,
  expires_at  timestamptz not null,
  -- "Chrome on a Mac" in the list of places where somebody is signed in, and in the mail about a new one.
  user_agent  text,
  ip_address  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index auth_session_user_idx on auth_session (user_id);

create table auth_account (                -- Google or Apple, tied to one of our users
  id                        text primary key,
  account_id                text not null,
  provider_id               text not null,
  user_id                   text not null references auth_user (id) on delete cascade,
  access_token              text,
  refresh_token             text,
  id_token                  text,
  access_token_expires_at   timestamptz,
  refresh_token_expires_at  timestamptz,
  scope                     text,
  password                  text check (password is null),     -- we have no passwords
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  unique (provider_id, account_id)
);
create index auth_account_user_idx on auth_account (user_id);

create table auth_verification (           -- the six numbers from the email, as a hash
  id          text primary key,
  identifier  text not null,
  value       text not null,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index auth_verification_identifier_idx on auth_verification (identifier);

create table auth_passkey (
  id             text primary key,
  name           text,
  public_key     text not null,
  user_id        text not null references auth_user (id) on delete cascade,
  credential_id  text not null unique,
  counter        integer not null,
  device_type    text not null,
  backed_up      boolean not null,
  transports     text,
  aaguid         text,
  created_at     timestamptz default now()
);
create index auth_passkey_user_idx on auth_passkey (user_id);

create table auth_rate_limit (
  id            text primary key,
  key           text not null unique,
  count         integer not null,
  last_request  bigint not null
);

do $$
declare t text;
begin
  foreach t in array array['auth_user','auth_session','auth_account','auth_verification','auth_passkey','auth_rate_limit']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to hb_auth', t);
    execute format('create policy auth_all on %I for all to hb_auth using (true) with check (true)', t);
  end loop;
end $$;

-- Our own code writes emails and answers customers, so it may read who somebody is, and nothing that opens
-- a door. It may end a person's sessions (sign out everywhere, a stopped account) and delete the person.
grant select (id, name, email, email_verified, created_at), delete on auth_user to hb_system;
grant update (name, email, email_verified, updated_at) on auth_user to hb_system;
create policy system_read on auth_user for select to hb_system using (true);
create policy system_update on auth_user for update to hb_system using (true) with check (true);
create policy system_delete on auth_user for delete to hb_system using (true);
grant select (id, user_id, user_agent, created_at, expires_at), delete on auth_session to hb_system;
create policy system_read on auth_session for select to hb_system using (true);
create policy system_delete on auth_session for delete to hb_system using (true);

-- A person sees themselves, and the people they work with.
grant select (id, name, email) on auth_user to hb_app;
create policy own_or_team_read on auth_user for select to hb_app
  using (id = (select app_user_id())
         or id in (select m.user_id from roastery_member m
                   where m.roastery_id = any ((select app_roastery_ids('staff'))::uuid[])));

-- The customer at Stripe that holds somebody's cards. Only our server knows the number.
create table stripe_customer (
  user_id             text primary key,
  stripe_customer_id  text not null unique,
  created_at          timestamptz not null default now()
);
alter table stripe_customer enable row level security;
grant select, insert, update, delete on stripe_customer to hb_system;
create policy system_all on stripe_customer for all to hb_system using (true) with check (true);

-- Timed work (docs/JOBS_AND_MESSAGES.md, part 2). One row for each job: when it is due next, and who has it
-- now. A job may run late or twice without harm, so a worker that dies only costs a few minutes.
create table job (
  name          text primary key,
  due_at        timestamptz not null default '2000-01-01',
  taken_until   timestamptz,
  last_run_at   timestamptz,
  last_error    text,
  failures      integer not null default 0
);
alter table job enable row level security;
grant select, insert, update, delete on job to hb_system;
create policy system_all on job for all to hb_system using (true) with check (true);
