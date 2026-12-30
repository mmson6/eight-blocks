-- A pickup as a card in the wallet of a phone (App 5.10, decision 0042). One for each order and each of the two wallets. What stands on it is
-- made anew each time from the order itself, so only a print of it is kept here.

create table wallet_card (
  -- The two wallets know the card by it.
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references orders (id) on delete cascade,
  wallet      text not null check (wallet in ('apple', 'google')),
  -- A print of what it says. The same words again are told to nobody. null: nobody has looked at it yet.
  said        text,
  -- When it said something else for the last time. A phone asks: is there a newer one?
  changed_at  timestamptz not null,
  -- From then on the hours of another day stand on it.
  turns_at    timestamptz,
  -- Picked up, cancelled or stopped. If the hand-over was a wrong tap, it is a card again.
  ended_at    timestamptz,
  created_at  timestamptz not null,
  unique (order_id, wallet)
);
create index wallet_card_turns_idx on wallet_card (turns_at) where ended_at is null;

-- iPhones that have such a card. Each gives itself a name for our cards only, and an address at which it hears that something has changed.
-- Google tells its phones itself.
create table wallet_phone (
  card_id     uuid not null references wallet_card (id) on delete cascade,
  device      text not null,
  address     text not null,
  created_at  timestamptz not null,
  primary key (card_id, device)
);
create index wallet_phone_device_idx on wallet_phone (device);

do $$
declare t text;
begin
  foreach t in array array['wallet_card', 'wallet_phone'] loop
    execute format('alter table %I enable row level security', t);
    execute format('grant select, insert, update, delete on %I to eb_system', t);
    execute format('create policy system_all on %I for all to eb_system using (true) with check (true)', t);
  end loop;
end $$;
