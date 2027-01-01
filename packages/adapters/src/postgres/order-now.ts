import {
  NotFound,
  nowOf,
  type OpenMatters,
  type OrderNow,
  type OrderRecord,
  type PlainDate,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "./actor";
import { ALL_STOPPED, NEW_BAG_STATE, STAYED_IN_THE_SHOP, STOP_COUNTS, UNSAFE } from "./open-matters";

/** So long somebody can still have a bag of a stopped roast at home. */
const WARNED_DAYS = 60;

interface Row extends Omit<OpenMatters, "box" | "choice"> {
  readonly id: string;
  readonly boxStatus: NonNullable<OpenMatters["box"]>["status"] | null;
  readonly expectedOn: PlainDate | null;
  readonly kind: NonNullable<OpenMatters["choice"]>["kind"] | null;
  readonly withoutAnswer: NonNullable<OpenMatters["choice"]>["withoutAnswer"] | null;
}

/**
 * What is true about each of these orders right now, by its id. Every page, list, email and notice asks here, so none of them says something else than
 * another one. Many orders cost one question, like a single one.
 */
export async function ordersNow(
  trx: Scoped,
  orders: readonly OrderRecord[],
  now: Date,
): Promise<(id: string) => OrderNow> {
  const warnedSince = new Date(now.getTime() - WARNED_DAYS * 86_400_000);
  const { rows } = await sql<Row>`
    select o.id, o.fulfilled_at as "gotItAt", went.at as "shippedAt",
      box.status as "boxStatus", box.expected_on as "expectedOn", hour.was as "wasPromised",
      asked.kind, asked.default_option as "withoutAnswer",
      case when o.fulfillment = 'pickup' and box.status = 'returned' then 'pick_up' else back.chosen end as "wantsBack",
      coalesce(other.bags, 1)::int as "newBags",
      ${ALL_STOPPED} as "isAllStopped",
      exists (select 1 from batch_stop_order b join batch_stop s on s.id = b.batch_stop_id
              where b.order_id = o.id and s.told_at is not null and ${STOP_COUNTS}) as "isStopOpen",
      exists (select 1 from order_item i join product_variant v on v.id = i.product_variant_id
              where i.order_id = o.id and i.quantity > 0 and i.roasted_on >= ${warnedSince}::date
                and ${UNSAFE} and not ${STAYED_IN_THE_SHOP}) as "isUnsafe"
    from orders o
    left join lateral (
      select s.status, s.expected_on from shipment s
      where s.order_id = o.id and s.status not in ('buying', 'cancelled')
      order by s.created_at desc limit 1) box on true
    left join lateral (
      select case when e.kind = 'shipped' then e.occurred_at end as at from order_event e
      where e.order_id = o.id and e.kind in ('shipped', 'returned')
      order by e.occurred_at desc, e.id desc limit 1) went on true
    left join lateral (
      select c.kind, c.default_option from order_choice c
      where c.order_id = o.id and c.chosen is null limit 1) asked on true
    left join lateral (
      -- It got lost on its way back, and they were asked anew: what they had wanted for it does not count anymore.
      select case when c.kind = 'returned' and c.chosen in ('ship', 'pick_up') then c.chosen end as chosen from order_choice c
      where c.order_id = o.id and c.kind in ('returned', 'late') order by c.created_at desc limit 1) back on true
    left join lateral (
      select (select sum(i.quantity) from order_item i where i.order_id = n.id) as bags from orders n
      where n.replaces_order_id = o.id and n.status <> 'draft'
      order by ${NEW_BAG_STATE} = 'off', n.number desc limit 1) other on true
    left join lateral (
      select coalesce(
        (select e.note::timestamptz from order_event e where e.order_id = o.id and e.kind = 'new_time' and e.note is not null
         order by e.occurred_at desc, e.id desc offset 1 limit 1),
        (select x.pickup_from from roast x where x.id = o.roast_id)) as was) hour on true
    where o.id = any(${orders.map((o) => o.id)}::uuid[])`.execute(trx);
  const also = new Map(
    rows.map(({ id, boxStatus, expectedOn, kind, withoutAnswer, ...row }) => [
      id,
      {
        ...row,
        box: boxStatus && { status: boxStatus, expectedOn },
        choice: kind && withoutAnswer && { kind, withoutAnswer },
      },
    ]),
  );
  return (id) => {
    const [order, more] = [orders.find((o) => o.id === id), also.get(id)];
    if (!order || !more) throw new NotFound("order");
    return nowOf(order, more, now);
  };
}

export const oneNow = async (trx: Scoped, order: OrderRecord, now: Date): Promise<OrderNow> =>
  (await ordersNow(trx, [order], now))(order.id);
