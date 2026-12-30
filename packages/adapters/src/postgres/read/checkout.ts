import { localTime, type MenuShop, NotFound, type PlainDate, roastedOnOf, type Who } from "@eightblocks/core";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { type Look, looksOf, PLAIN } from "../looks";
import { loadShops } from "../menu";
import { asSystem } from "../roles";
import { type RegularBehind, regularBehind } from "./regular";

export interface CheckoutForPage {
  readonly id: string;
  readonly number: string;
  readonly status: "open" | "paid" | "failed" | "expired";
  readonly paying: boolean;
  readonly userId: string | null;
  readonly email: string | null;
  readonly paidAt: Date | null;
  readonly today: PlainDate;
  readonly name: string;
  readonly totalCents: number;
  /** It was the first one of a regular order, or one of its turns. */
  readonly regular: RegularBehind | null;
  /** Whose link they came through, and what they get for it. */
  readonly friend: { readonly name: string; readonly points: number } | null;
  readonly gift: { readonly to: string; readonly waits: boolean } | null;
  readonly orders: readonly {
    readonly number: string;
    readonly shop: MenuShop;
    readonly get: "pickup" | "shipping";
    readonly roastOn: PlainDate | null;
    readonly roastedOn: PlainDate | null;
    readonly pickupFrom: Date | null;
    readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
    readonly photo: { readonly key: string; readonly alt: string } | null;
    readonly look: Look;
    readonly coffees: readonly {
      readonly name: string;
      readonly size: string;
      readonly grind: string;
      readonly quantity: number;
      readonly cents: number;
    }[];
    readonly coffeeCents: number;
    readonly discountCents: number;
    readonly points: number;
    readonly pointsCents: number;
    readonly shippingCents: number;
    readonly taxCents: number;
    readonly totalCents: number;
  }[];
}

/** One payment, for the person who made it (Web 2.7, 2.12). */
export const readCheckout = (db: Database, who: Who, id: string, now: Date): Promise<CheckoutForPage> =>
  withLook(db, who, async (trx) => {
    const visible = await trx.selectFrom("checkout").select("id").where("id", "=", id).executeTakeFirst();
    if (!visible) throw new NotFound("checkout");
    return asSystem(trx, () => load(trx, id, now));
  });

async function load(trx: Scoped, id: string, now: Date): Promise<CheckoutForPage> {
  const c = await trx
    .selectFrom("checkout as c")
    .leftJoin("auth_user as u", "u.id", "c.user_id")
    .select([
      "c.id",
      "c.number",
      "c.status",
      "c.paying_since",
      "c.user_id",
      "c.guest_email",
      "c.paid_at",
      "c.total_cents",
      "u.email",
    ])
    .where("c.id", "=", id)
    .executeTakeFirstOrThrow();
  const orders = await trx
    .selectFrom("orders as o")
    .leftJoin("roast as r", "r.id", "o.roast_id")
    .selectAll("o")
    .select("r.pickup_from")
    .where("o.checkout_id", "=", id)
    .where("o.replaces_order_id", "is", null)
    .execute();
  const items =
    orders.length === 0
      ? []
      : await trx
          .selectFrom("order_item as i")
          .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
          .leftJoin("product_photo as p", (j) =>
            j.onRef("p.product_id", "=", "v.product_id").on("p.status", "=", "ready"),
          )
          .distinctOn("i.id")
          .selectAll("i")
          .select(["p.file_key", "p.alt", "v.product_id"])
          .where(
            "i.order_id",
            "in",
            orders.map((o) => o.id),
          )
          .orderBy("i.id")
          .orderBy("p.sort_order")
          .execute();
  const friend = await trx
    .selectFrom("invite_use as i")
    .leftJoin("invite_code as w", "w.code", "i.code")
    .leftJoin("auth_user as s", "s.id", "w.user_id")
    .select(["i.for_friend as points", "s.name"])
    .where("i.checkout_id", "=", id)
    .executeTakeFirst();
  const gift = await trx
    .selectFrom("gift as g")
    .innerJoin("orders as o", "o.id", "g.order_id")
    .select(["g.to_name as to", "o.waits_for_address as waits"])
    .where("o.checkout_id", "=", id)
    .executeTakeFirst();
  const shops = await loadShops(trx, now, [...new Set(orders.map((o) => o.roastery_id))]);
  const looks = await looksOf(
    trx,
    items.map((i) => i.product_id),
  );
  const first = orders[0] ? shops.get(orders[0].roastery_id) : undefined;
  return {
    id: c.id,
    number: `EB-${c.number}`,
    status: c.status,
    paying: c.paying_since !== null,
    userId: c.user_id,
    email: c.guest_email ?? c.email,
    paidAt: c.paid_at,
    today: localTime(now, first?.timeZone ?? "UTC").day,
    name: orders[0]?.pickup_name ?? "",
    totalCents: c.total_cents,
    regular: await regularBehind(trx, { checkoutId: id }),
    friend: friend ? { name: friend.name ?? "", points: friend.points } : null,
    gift: gift ?? null,
    orders: orders
      .flatMap((o) => {
        const shop = shops.get(o.roastery_id);
        if (!shop) return [];
        const mine = items.filter((i) => i.order_id === o.id);
        const pictured = mine.find((i) => i.file_key !== null);
        return [
          {
            number: o.number,
            shop,
            get: o.fulfillment,
            roastOn: o.roast_date,
            roastedOn: roastedOnOf(
              mine.map((i) => ({
                roastedOn: i.roasted_on,
                quantity: i.quantity,
                replaced: 0,
                moneyBack: i.money_back_bags,
              })),
            ),
            pickupFrom: o.pickup_from,
            arrives:
              o.arrives_from && o.arrives_until ? { from: o.arrives_from, until: o.arrives_until } : null,
            photo: pictured?.file_key ? { key: pictured.file_key, alt: pictured.alt ?? "" } : null,
            look: looks.get((pictured ?? mine[0])?.product_id ?? "") ?? PLAIN,
            coffees: mine.map((i) => ({
              name: i.name_snapshot,
              size: i.size_snapshot,
              grind: i.grind,
              quantity: i.quantity,
              cents: i.unit_price_cents * i.quantity,
            })),
            coffeeCents: o.subtotal_cents,
            discountCents: o.discount_cents,
            points: o.points_used,
            pointsCents: o.points_cents,
            shippingCents: o.shipping_cents,
            taxCents: o.tax_cents,
            totalCents: o.total_cents,
          },
        ];
      })
      // What comes first stands first.
      .sort((a, b) => ((a.roastOn ?? "") < (b.roastOn ?? "") ? -1 : 1)),
  };
}
