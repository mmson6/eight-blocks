-- A refund whose card is closed comes back to us (docs/FLOWS.md, "When a refund does not arrive"). The customer still has a right to
-- it, so one of us pays it another way and writes down how. Until then it stands at the top of our page (10.1), and in the books on
-- `owed_to_customers`.
alter table refund
  add column came_back_at  timestamptz,
  add column other_way_at  timestamptz,
  add column other_way_by  text,
  add column other_way_how text check (length(other_way_how) between 3 and 200);

update refund f set came_back_at = coalesce(
  (select max(j.occurred_at) from journal_entry j where j.ref = f.id::text and j.kind = 'refund_came_back'), f.created_at)
where f.status = 'failed';

alter table refund
  add constraint refund_came_back check ((status = 'failed') = (came_back_at is not null)),
  add constraint refund_other_way check (
    (other_way_at is null and other_way_by is null and other_way_how is null)
    or (status = 'failed' and other_way_at is not null and other_way_by is not null and other_way_how is not null));

-- It waits for one of us.
create index refund_came_back_idx on refund (came_back_at) where status = 'failed' and other_way_at is null;

-- The customer reads it at the order.
grant select (came_back_at, other_way_at, other_way_how) on refund to hb_app;

-- Two refunds did not count as given, so the next one of the same order gave their money once more. What came back: we owe it another
-- way. And "charged twice": a payment here has one charge, so it means that somebody bought twice, and the order that is one too many
-- ends with all its money back, like any other.
create or replace function refund_within_payment() returns trigger
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
declare
  paid record;
  back record;
begin
  -- The lock lets a second refund of this order wait until the first one is written.
  select o.subtotal_cents as coffee, o.discount_cents + o.points_cents as ours, o.tax_cents as tax,
         o.shipping_cents as shipping
    into paid from orders o where o.id = new.order_id for no key update;
  if new.postage_payment_id is not null then
    select 0 as coffee, 0 as ours, 0 as tax, p.amount_cents as shipping into paid
      from postage_payment p
      where p.id = new.postage_payment_id and p.order_id = new.order_id and p.status = 'paid';
    if not found then
      raise exception 'This postage was not paid for this order' using errcode = 'check_violation';
    end if;
  end if;
  select coalesce(sum(f.coffee_cents), 0) as coffee, coalesce(sum(f.ours_cents), 0) as ours,
         coalesce(sum(f.tax_cents), 0) as tax, coalesce(sum(f.shipping_cents), 0) as shipping
    into back from refund f
    where f.order_id = new.order_id
      and f.postage_payment_id is not distinct from new.postage_payment_id;
  if back.coffee + new.coffee_cents > paid.coffee or back.tax + new.tax_cents > paid.tax
     or back.shipping + new.shipping_cents > paid.shipping
     or (paid.coffee - back.coffee - new.coffee_cents) - (paid.ours - back.ours - new.ours_cents) < 0 then
    raise exception 'A refund cannot be more than what was paid' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- The sale is undone, whichever way the money finds its customer. Before, an undone sale counted as sold again in the numbers of the
-- owner and on the sales tax sheet, once the card turned out to be closed.
create or replace function app_order_refunds(shop uuid, since date, until date, by_day text default 'handed_over')
  returns table (order_id uuid, on_day date, coffee_cents integer, tax_cents integer, tax_filed_by text,
                 fee_back_cents integer, card_fee_back_cents integer)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select f.order_id, (f.created_at at time zone r.timezone)::date, f.coffee_cents, f.tax_cents, o.tax_filed_by,
           f.fee_back_cents, f.card_fee_back_cents
    from refund f
    join orders o on o.id = f.order_id
    join roastery r on r.id = o.roastery_id
    left join order_transfer t on t.order_id = o.id
    where o.roastery_id = shop
      and f.undoes_sale
      and app_may_count(shop)
      and (by_day = 'paid' or f.created_at >= t.released_at)
      and (f.created_at at time zone r.timezone)::date between since and until
  $$;
