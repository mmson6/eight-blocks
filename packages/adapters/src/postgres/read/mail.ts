import { type Address, localTime, type PlainDate } from "@hereabouts/core";
import type { Scoped } from "../actor";
import { loadShops } from "../menu";

/** One order with everything an email about it may say. Runs as `hb_system`. */
export interface OrderForMail {
  readonly id: string;
  readonly checkoutId: string;
  readonly number: string;
  readonly status: string;
  readonly userId: string | null;
  readonly email: string | null;
  readonly name: string;
  readonly code: string;
  readonly shopId: string;
  readonly shop: string;
  readonly shopSlug: string;
  readonly timeZone: string;
  readonly today: PlainDate;
  readonly get: "pickup" | "shipping";
  readonly roastOn: PlainDate | null;
  readonly roastedOn: PlainDate | null;
  readonly pickupFrom: Date | null;
  readonly changeUntil: Date | null;
  readonly holdUntil: PlainDate | null;
  readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
  readonly shipTo: Address | null;
  readonly street: string;
  readonly neighborhood: string | null;
  readonly hours: readonly { readonly weekday: number; readonly opens: number; readonly closes: number }[];
  readonly bags: readonly {
    readonly name: string;
    readonly size: string;
    readonly grind: string;
    readonly quantity: number;
    readonly cents: number;
    readonly photoKey: string | null;
  }[];
  readonly money: {
    readonly coffee: number;
    readonly discount: number;
    readonly shipping: number;
    readonly tax: number;
    readonly total: number;
    readonly shopGets: number;
  };
  readonly isTest: boolean;
}

export async function ordersForMail(
  trx: Scoped,
  now: Date,
  which: { readonly checkoutId: string } | { readonly orderId: string },
): Promise<OrderForMail[]> {
  let query = trx
    .selectFrom("orders as o")
    .innerJoin("checkout as c", "c.id", "o.checkout_id")
    .leftJoin("auth_user as u", "u.id", "c.user_id")
    .leftJoin("roast as r", "r.id", "o.roast_id")
    .leftJoin("order_transfer as t", "t.order_id", "o.id")
    .selectAll("o")
    .select(["c.guest_email", "u.email as user_email", "r.pickup_from", "t.amount_cents as shop_gets"]);
  query =
    "orderId" in which
      ? query.where("o.id", "=", which.orderId)
      : query.where("o.checkout_id", "=", which.checkoutId).where("o.replaces_order_id", "is", null);
  const rows = await query.orderBy("o.number").execute();
  if (rows.length === 0) return [];

  const items = await trx
    .selectFrom("order_item as i")
    .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
    .leftJoin("product_photo as p", (j) =>
      j.onRef("p.product_id", "=", "v.product_id").on("p.status", "=", "ready"),
    )
    .distinctOn(["i.id"])
    .select([
      "i.id",
      "i.order_id",
      "i.name_snapshot",
      "i.size_snapshot",
      "i.grind",
      "i.quantity",
      "i.unit_price_cents",
      "i.roasted_on",
      "p.file_key",
    ])
    .where(
      "i.order_id",
      "in",
      rows.map((r) => r.id),
    )
    .orderBy("i.id")
    .orderBy("p.sort_order")
    .execute();
  const shops = await loadShops(trx, now, [...new Set(rows.map((r) => r.roastery_id))]);

  return rows.flatMap((o) => {
    const shop = shops.get(o.roastery_id);
    if (!shop) return [];
    const bags = items.filter((i) => i.order_id === o.id);
    return [
      {
        id: o.id,
        checkoutId: o.checkout_id,
        number: o.number,
        status: o.status,
        userId: o.user_id,
        email: o.user_email ?? o.guest_email,
        name: o.pickup_name ?? "",
        code: o.pickup_code ?? "",
        shopId: shop.id,
        shop: shop.name,
        shopSlug: shop.slug,
        timeZone: shop.timeZone,
        today: localTime(now, shop.timeZone).day,
        get: o.fulfillment,
        roastOn: o.roast_date,
        roastedOn: bags.find((b) => b.roasted_on !== null)?.roasted_on ?? null,
        pickupFrom: o.pickup_from,
        changeUntil: o.change_until,
        holdUntil: o.hold_until,
        arrives: o.arrives_from && o.arrives_until ? { from: o.arrives_from, until: o.arrives_until } : null,
        shipTo: o.ship_to as unknown as Address | null,
        street: shop.street ?? "",
        neighborhood: shop.neighborhood?.name ?? null,
        hours: shop.hours,
        bags: bags.map((b) => ({
          name: b.name_snapshot,
          size: b.size_snapshot,
          grind: b.grind,
          quantity: b.quantity,
          cents: b.unit_price_cents * b.quantity,
          photoKey: b.file_key,
        })),
        money: {
          coffee: o.subtotal_cents,
          discount: o.discount_cents,
          shipping: o.shipping_cents,
          tax: o.tax_cents,
          total: o.total_cents,
          shopGets: o.shop_gets ?? 0,
        },
        isTest: o.is_test,
      },
    ];
  });
}

/** The team members of a shop who want a mail about this. Without a setting of their own, everybody who may hears it. */
export async function shopPeople(
  trx: Scoped,
  roasteryId: string,
  topic: "new_order_each" | "problem" | "pickup_waiting" | "monday_review" | null,
  roles: readonly ("owner" | "manager" | "staff" | "accountant")[],
): Promise<{ readonly userId: string; readonly email: string; readonly name: string }[]> {
  const rows = await trx
    .selectFrom("roastery_member as m")
    .innerJoin("auth_user as u", "u.id", "m.user_id")
    .leftJoin("roastery_alert as a", (j) =>
      j
        .onRef("a.roastery_id", "=", "m.roastery_id")
        .onRef("a.user_id", "=", "m.user_id")
        .on("a.topic", "=", topic ?? "problem"),
    )
    .select(["u.id", "u.email", "u.name", "m.role", "a.enabled"])
    .where("m.roastery_id", "=", roasteryId)
    .where("m.role", "in", [...roles])
    .execute();
  return rows
    .filter((r) => topic === null || r.enabled !== false)
    .map((r) => ({ userId: r.id, email: r.email, name: r.name }));
}
