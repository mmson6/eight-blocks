import type { PlainDate } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "./actor";

const NONE = "00000000-0000-0000-0000-000000000000";

/** Reports that are not over. */
export const NOT_OVER = sql`('open', 'second_look', 'calling', 'waits_for_shop', 'waits_for_photo', 'waits_for_customer')`;

/**
 * A roast was stopped, and for the order `b` nothing is settled yet. A stop that was taken back counts as long as somebody who was told
 * has not chosen: what the email promised stays (docs/PROBLEMS.md, part 4). `s` is the stop.
 */
export const STOP_COUNTS = sql<boolean>`(b.choice is null and (s.reopened_at is null or s.told_at is not null))`;

/**
 * When somebody at the shop put together what leaves it: they handed the others over, or printed the label for the box. Whoever did that knew of every
 * stop before it. `o` is the order.
 */
const PUT_TOGETHER_AT = sql<Date>`(case when o.fulfillment = 'pickup' then o.fulfilled_at else (
  select max(h.created_at) from shipment h where h.order_id = o.id and h.status <> 'cancelled') end)`;
/**
 * A bag of a stopped roast never leaves the shop (`mayLeaveTheShop`). Whoever came for the other coffee of the same order went home without it, and it is
 * not in their box either. So it does not stand on their shelf, and nobody asks how it was. `stayedThere` in packages/core says the same. `o` is the
 * order, `i` the line, `v` its size.
 */
export const STAYED_IN_THE_SHOP = sql<boolean>`(exists (
  select 1 from batch_stop s where s.roasted_on = i.roasted_on and s.stopped_at < ${PUT_TOGETHER_AT}
    and (s.reopened_at is null or s.reopened_at > ${PUT_TOGETHER_AT})
    and (v.product_id = s.product_id
         or i.made_of @> jsonb_build_array(jsonb_build_object('product_id', s.product_id::text)))))`;

/**
 * The shop or the mail says that they have it, and they do not: somebody else picked it up, or no box was at the door. We believed them, and another bag
 * comes instead. If the bag was found and handed over later, it is theirs again. `o` is the order.
 */
export const NEVER_CAME = sql<boolean>`(exists (
  select 1 from problem_report r where r.order_id = o.id and r.order_item_id is null and r.status = 'approved'
    and r.reason in ('given_to_someone_else', 'not_here') and r.decided_at >= o.fulfilled_at))`;

/**
 * How another bag `n` stands, for one that went wrong. It does not come if its money went back, or if it was stopped as well: then the next one counts.
 */
export const NEW_BAG_STATE = sql<"comes" | "there" | "off">`(case
  when n.status in ('cancelled', 'refunded') or (n.status = 'fulfilled' and n.fulfilled_at is null) then 'off'
  when n.fulfilled_at is not null then 'there' else 'comes' end)`;
/** Another bag was to come for the order `o`, and none does. */
export const NEW_BAG_IS_OFF = sql<boolean>`coalesce((
  select bool_and(${NEW_BAG_STATE} = 'off') from orders n where n.replaces_order_id = o.id and n.status <> 'draft'), false)`;

/** `HELD`, as somebody knew it before this moment. */
const heldBefore = (at: Date | null) => sql<boolean>`exists (
  select 1 from batch_stop s left join batch_stop_order b on b.batch_stop_id = s.id and b.order_id = i.order_id
  where s.roasted_on = i.roasted_on and (${at}::timestamptz is null or s.stopped_at < ${at}::timestamptz)
    and (v.product_id = s.product_id
         or i.made_of @> jsonb_build_array(jsonb_build_object('product_id', s.product_id::text)))
    and (s.reopened_at is null or (b.order_id is not null and ${STOP_COUNTS})))`;

/** This line is from a stopped roast, so nobody hands it over or mails it. `i` is the line, `v` its size. */
const HELD = heldBefore(null);

/** The same line, and it was stopped for safety, and nobody has said that it is fine after all. So nobody should drink it. */
export const UNSAFE = sql<boolean>`exists (
  select 1 from batch_stop s where s.kind = 'safety' and s.reopened_at is null and s.roasted_on = i.roasted_on
    and (v.product_id = s.product_id
         or i.made_of @> jsonb_build_array(jsonb_build_object('product_id', s.product_id::text))))`;

/** The last thing that the mail did with the order `o` was to bring its box back to the shop. */
export const CAME_BACK = sql<boolean>`coalesce((
  select s.status = 'returned' and s.settled_at is null from shipment s where s.order_id = o.id
  order by s.created_at desc limit 1), false)`;

/**
 * Nothing of the order `o` can leave the shop now: every bag of it is from a stopped roast (`isAllHeld`), nobody can make one, or the mail brought the
 * box back, and the customer has not said what they want instead.
 */
export const CANNOT_LEAVE = sql<boolean>`(
  not exists (select 1 from order_item i join product_variant v on v.id = i.product_variant_id
              where i.order_id = o.id and i.quantity > 0 and not ${HELD})
  or exists (select 1 from order_choice c where c.order_id = o.id and c.chosen is null and c.kind in ('cannot_make', 'returned')))`;

/**
 * The shop has said another hour for the order `o`. `ready_by` alone does not tell: a box that came back has an hour of its own, too
 * (`waitAtTheShop`).
 */
export const NAMED_NEW_TIME = sql<boolean>`(o.ready_by is not null and exists (
  select 1 from order_event e where e.order_id = o.id and e.kind = 'new_time'))`;

/** They did not get this bag when they came for the others, or it cannot leave now. `o` is the order, `i` the line, `v` its size. */
export const NOT_FOR_THEM = sql<boolean>`(case when o.fulfillment = 'pickup' and o.fulfilled_at is not null
  then ${STAYED_IN_THE_SHOP} else ${HELD} end)`;

/** Bags of these orders that nobody hands over, by the order. */
export async function heldBackIn(
  trx: Scoped,
  orderIds: readonly string[],
  /** Only by stops from before this moment. */
  before: Date | null = null,
): Promise<ReadonlyMap<string, readonly string[]>> {
  const held = new Map<string, string[]>();
  if (orderIds.length === 0) return held;
  const { rows } = await sql<{ id: string; order_id: string }>`
    select i.id, i.order_id
    from order_item i
    join product_variant v on v.id = i.product_variant_id
    where i.order_id = any(${orderIds}::uuid[]) and i.quantity > 0 and ${heldBefore(before)}`.execute(trx);
  for (const r of rows) held.set(r.order_id, [...(held.get(r.order_id) ?? []), r.id]);
  return held;
}

/** When the label on the box of an order was asked for, of the last one that was not cancelled. */
export async function labelledAt(trx: Scoped, orderId: string): Promise<Date | null> {
  const box = await trx
    .selectFrom("shipment")
    .select("created_at")
    .where("order_id", "=", orderId)
    .where("status", "!=", "cancelled")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return box?.created_at ?? null;
}

/** Why a box with a label on it must not go out like this. part: only one of its coffees was stopped, and it was packed before. */
export type WhyItStays = "stopped" | "part" | "money_back" | "new_bag";
/** Boxes of a shop that have a label, and that USPS has not scanned yet. Whoever stopped a roast or gave money back thinks of the shelf first. */
export async function boxesThatStay(trx: Scoped, shopId: string): Promise<ReadonlyMap<string, WhyItStays>> {
  const rows = await trx
    .selectFrom("shipment as h")
    .innerJoin("orders as o", "o.id", "h.order_id")
    .select(["o.id", "o.status", "h.created_at", NEW_BAG_IS_OFF.as("is_off")])
    .where("o.roastery_id", "=", shopId)
    .where("o.is_test", "=", false)
    .where("h.status", "in", ["label", "buying"])
    .execute();
  const all = new Map<string, WhyItStays>();
  const ids = rows.map((r) => r.id);
  const held = await heldBackIn(trx, ids);
  const items = await trx
    .selectFrom("order_item")
    .select(["order_id", (e) => e.fn.countAll<number>().as("n")])
    .where("order_id", "in", ids.length > 0 ? ids : [NONE])
    .where("quantity", ">", 0)
    .groupBy("order_id")
    .execute();
  for (const r of rows) {
    const stays = held.get(r.id) ?? [];
    if (stays.length > 0 && stays.length === Number(items.find((i) => i.order_id === r.id)?.n))
      all.set(r.id, "stopped");
    else if (["cancelled", "refunded"].includes(r.status)) all.set(r.id, "money_back");
    else if (r.status === "fulfilled") all.set(r.id, r.is_off ? "money_back" : "new_bag");
    else if (stays.length > ((await heldBackIn(trx, [r.id], r.created_at)).get(r.id)?.length ?? 0))
      all.set(r.id, "part");
  }
  return all;
}

/** The bags of these lines that stay in the shop, by the stop that keeps them there. */
export async function stoppedIn(
  trx: Scoped,
  items: readonly { readonly id: string; readonly quantity: number }[],
): Promise<readonly { readonly id: string; readonly coffee: string; readonly bags: number }[]> {
  if (items.length === 0) return [];
  const { rows } = await sql<{ item: string; id: string; coffee: string }>`
    select distinct on (i.id) i.id as item, s.id, p.name as coffee from order_item i
    join product_variant v on v.id = i.product_variant_id
    join batch_stop s on s.roasted_on = i.roasted_on
      and (v.product_id = s.product_id
           or i.made_of @> jsonb_build_array(jsonb_build_object('product_id', s.product_id::text)))
    join product p on p.id = s.product_id
    where i.id = any(${items.map((i) => i.id)}::uuid[])
    order by i.id, s.reopened_at is not null, s.stopped_at desc`.execute(trx);
  const all = new Map<string, { id: string; coffee: string; bags: number }>();
  for (const r of rows) {
    const one = all.get(r.id) ?? { id: r.id, coffee: r.coffee, bags: 0 };
    all.set(r.id, { ...one, bags: one.bags + (items.find((i) => i.id === r.item)?.quantity ?? 0) });
  }
  return [...all.values()].sort((a, b) => b.bags - a.bags || a.coffee.localeCompare(b.coffee));
}

type BoxStatus = "label" | "in_transit" | "late" | "delivered" | "returning" | "returned";
/** The last box of an order. */
export interface BoxNow {
  readonly status: BoxStatus;
  readonly expectedOn: PlainDate | null;
}
/** The last box of each of these orders, with the day that the mail names for it. */
export async function boxesOf(
  trx: Scoped,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, BoxNow>> {
  if (orderIds.length === 0) return new Map();
  const { rows } = await sql<{ order_id: string; status: BoxStatus; expected_on: PlainDate | null }>`
    select distinct on (order_id) order_id, status, expected_on from shipment
    where order_id = any(${orderIds}::uuid[]) and status not in ('buying', 'cancelled')
    order by order_id, created_at desc`.execute(trx);
  return new Map(rows.map((r) => [r.order_id, { status: r.status, expectedOn: r.expected_on }]));
}

/** So long somebody can still have a bag of it at home. */
const WARNED_DAYS = 60;
/** Which of these orders brought somebody a bag that nobody should drink, or have it on its way to them. */
export async function unsafeWith(
  trx: Scoped,
  orderIds: readonly string[],
  now: Date,
): Promise<ReadonlySet<string>> {
  if (orderIds.length === 0) return new Set();
  const since = new Date(now.getTime() - WARNED_DAYS * 86_400_000);
  const { rows } = await sql<{ id: string }>`
    select distinct o.id from orders o
    join order_item i on i.order_id = o.id
    join product_variant v on v.id = i.product_variant_id
    where o.id = any(${orderIds}::uuid[]) and i.quantity > 0 and ${UNSAFE} and not ${STAYED_IN_THE_SHOP}
      and i.roasted_on >= ${since}::date
      and (o.fulfilled_at is not null or exists (
        select 1 from shipment b where b.order_id = o.id and b.first_scan_at is not null
          and b.status in ('in_transit', 'late', 'delivered')))`.execute(trx);
  return new Set(rows.map((r) => r.id));
}

/** Bags of this order that nobody can make, and the customer has not said what they want instead. */
export async function missingNow(trx: Scoped, orderId: string): Promise<readonly string[]> {
  const { rows } = await sql<{ items: string | null }>`
    select c.options -> 'offers' ->> 'items' as items from order_choice c
    where c.order_id = ${orderId} and c.chosen is null and c.kind = 'cannot_make'`.execute(trx);
  return rows[0]?.items?.split(",") ?? [];
}

/**
 * The customer of the order `o` has to say how it goes on. A day that moved for the first time is none of these questions: whoever says nothing
 * takes the new one.
 */
export const CUSTOMER_CHOOSES = sql<boolean>`(
  exists (select 1 from order_choice c
          where c.order_id = o.id and c.chosen is null and c.default_option not in ('new_day', 'wait'))
  or exists (select 1 from batch_stop_order b join batch_stop s on s.id = b.batch_stop_id
             where b.order_id = o.id and s.told_at is not null and ${STOP_COUNTS}))`;

/** Somebody has to answer first about the order `o`: the customer, the shop, or one of us. */
export const SOMETHING_IS_OPEN = sql<boolean>`(
  exists (select 1 from order_choice c where c.order_id = o.id and c.chosen is null)
  or exists (select 1 from problem_report p where p.order_id = o.id and p.status in ${NOT_OVER})
  or exists (select 1 from batch_stop_order b join batch_stop s on s.id = b.batch_stop_id
             where b.order_id = o.id and ${STOP_COUNTS}))`;
