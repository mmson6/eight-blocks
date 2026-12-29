import type { EveryWeeks } from "@eightblocks/core";
import type { Scoped } from "../actor";

export interface RegularBehind {
  readonly id: string;
  readonly everyWeeks: EveryWeeks;
}

/** The regular order behind an order or a payment, if there is one (Web 12.7). */
export async function regularBehind(
  trx: Scoped,
  what: { readonly orderId: string } | { readonly checkoutId: string },
): Promise<RegularBehind | null> {
  const row = await trx
    .selectFrom("subscription_turn as t")
    .innerJoin("subscription as s", "s.id", "t.subscription_id")
    .innerJoin("orders as o", "o.id", "t.order_id")
    .select(["s.id", "s.every_weeks"])
    .where((e) =>
      "orderId" in what ? e("o.id", "=", what.orderId) : e("o.checkout_id", "=", what.checkoutId),
    )
    .executeTakeFirst();
  return row ? { id: row.id, everyWeeks: row.every_weeks as EveryWeeks } : null;
}

/** How often each of these orders comes, for a list. Those that came once are not in it. */
export async function regularsBehind(
  trx: Scoped,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, EveryWeeks>> {
  if (orderIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom("subscription_turn as t")
    .innerJoin("subscription as s", "s.id", "t.subscription_id")
    .select(["t.order_id", "s.every_weeks"])
    .where("t.order_id", "in", [...orderIds])
    .execute();
  return new Map(rows.flatMap((x) => (x.order_id ? [[x.order_id, x.every_weeks as EveryWeeks]] : [])));
}

/** What regular orders will add to this roast when orders for it close. Until then they only keep their place. */
export async function regularBagsIn(
  trx: Scoped,
  roastId: string,
): Promise<{ readonly name: string; readonly bags: number }[]> {
  const rows = await trx
    .selectFrom("subscription_turn as t")
    .innerJoin("subscription as s", "s.id", "t.subscription_id")
    .innerJoin("product_variant as v", "v.id", "s.product_variant_id")
    .innerJoin("product as p", "p.id", "v.product_id")
    .select((e) => ["p.name", e.fn.sum<number>("s.quantity").as("bags")])
    .where("t.roast_id", "=", roastId)
    .where("t.status", "in", ["planned", "set_aside", "card_failed"])
    .where("s.status", "=", "active")
    .groupBy("p.name")
    .orderBy("p.name")
    .execute();
  return rows.map((r) => ({ name: r.name, bags: Number(r.bags) }));
}

/** The regular orders of somebody that go on or wait, for us (Web 10.20). */
export async function regularsOf(trx: Scoped, userId: string) {
  const rows = await trx
    .selectFrom("subscription as s")
    .innerJoin("roastery as r", "r.id", "s.roastery_id")
    .innerJoin("product_variant as v", "v.id", "s.product_variant_id")
    .innerJoin("product as p", "p.id", "v.product_id")
    .select(["s.id", "p.name as coffee", "r.name as shop", "s.quantity", "s.every_weeks", "s.status"])
    .where("s.user_id", "=", userId)
    .where("s.status", "!=", "stopped")
    .orderBy("s.agreed_at")
    .execute();
  return rows.map(({ every_weeks, status, ...r }) => ({
    ...r,
    everyWeeks: every_weeks as EveryWeeks,
    paused: status === "paused",
  }));
}
