import {
  type Address,
  type AlertTopic,
  addDays,
  boxOf,
  boxPrice,
  closedDaysOf,
  type GiftOfOrder,
  hearsAtFirst,
  hoursFromToday,
  isFromShelf,
  localTime,
  mayHear,
  type OrderNow,
  type PlainDate,
  type PromisedRules,
  promisesOf,
  roastedOnOf,
  shelfPromise,
  singleDaysOf,
  stillArrives,
  type TeamRole,
  withPromised,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadShops } from "../menu";
import { NAMED_NEW_TIME, NOT_FOR_THEM, STAYED_IN_THE_SHOP, UNSAFE } from "../open-matters";
import { ordersNow } from "../order-now";
import { giftFrom } from "../stores/gifts";
import { counterNameOf, loadOrders } from "../stores/orders";
import { isPerson } from "../team-role";

/** One order with everything an email about it may say. Runs as `eb_system`. */
export interface OrderForMail {
  /** The name as the counter reads it. */
  readonly counterName: string;
  /** With a bag that was ready: by then somebody has taken it away, at night within the first hour of the next open day. */
  readonly shelfPromise: Date | null;
  readonly id: string;
  readonly checkoutId: string;
  readonly number: string;
  readonly status: string;
  /** Something was wrong with another one, and this comes for it. */
  readonly isNewBag: boolean;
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
  /** The shop has named a new hour once. */
  readonly newTime: boolean;
  readonly changeUntil: Date | null;
  readonly holdUntil: PlainDate | null;
  /** What is true about it right now. */
  readonly state: OrderNow;
  /** null: nobody knows it, for example because the box should have left yesterday and still stands in the shop. */
  readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
  /** The hour or the day that we had named is over, and it is still in the shop. */
  readonly isOverdue: boolean;
  /** The day on which the box was planned to leave. */
  readonly leavesOn: PlainDate | null;
  readonly shipTo: Address | null;
  /** Somebody else drinks it. `waits`: nobody has said where it goes. */
  readonly gift: (GiftOfOrder & { readonly waits: boolean }) | null;
  readonly street: string;
  readonly neighborhood: string | null;
  readonly hours: readonly { readonly weekday: number; readonly opens: number; readonly closes: number }[];
  /** Those of every week. */
  readonly week: readonly { readonly weekday: number; readonly opens: number; readonly closes: number }[];
  readonly closedDays: readonly { readonly from: PlainDate; readonly until: PlainDate }[];
  readonly otherDays: ReturnType<typeof singleDaysOf>;
  readonly placedAt: Date | null;
  readonly readyAt: Date | null;
  readonly gotItAt: Date | null;
  /** "visa", "6411" */
  readonly card: { readonly brand: string; readonly last4: string } | null;
  /** What is in it now. */
  readonly bags: readonly BagForMail[];
  /** What was bought, too, and the order goes on without: nobody could make it, and the money went back. */
  readonly without: readonly BagForMail[];
  readonly money: {
    readonly coffee: number;
    readonly discount: number;
    readonly points: number;
    readonly pointsWorth: number;
    readonly shipping: number;
    readonly tax: number;
    readonly total: number;
    readonly shopGets: number;
  };
  readonly isTest: boolean;
  /** What it would cost to mail it after all. null: this shop does not ship. */
  readonly shipCents: number | null;
  /** After so many days a box counts as late. */
  readonly lateDays: number;
  /** The rules of its city that stand on pages. */
  readonly promises: ReturnType<typeof promisesOf>;
}

interface BagForMail {
  readonly id: string;
  readonly productId: string;
  /** It was one of the ready bags. */
  readonly fromShelf: boolean;
  /** The roast of the order still has to make it. */
  readonly isAwaited: boolean;
  /** Its roast was stopped, so it stays in the shop when the others go. */
  readonly stays: boolean;
  /** They have it, or it is on its way to them, and nobody should drink it. */
  readonly unsafe: boolean;
  readonly roastedOn: PlainDate | null;
  /** Counted from its roast. */
  readonly best: { readonly from: PlainDate; readonly until: PlainDate } | null;
  readonly name: string;
  readonly size: string;
  readonly grind: string;
  readonly quantity: number;
  readonly cents: number;
  readonly photoKey: string | null;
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
    .select([
      "c.guest_email",
      "c.card_brand",
      "c.card_last4",
      "u.email as user_email",
      "r.pickup_from",
      "t.amount_cents as shop_gets",
      NAMED_NEW_TIME.as("named_new_time"),
    ]);
  query =
    "orderId" in which
      ? query.where("o.id", "=", which.orderId)
      : query.where("o.checkout_id", "=", which.checkoutId).where("o.replaces_order_id", "is", null);
  const rows = await query.orderBy("o.number").execute();
  if (rows.length === 0) return [];

  const items = await trx
    .selectFrom("order_item as i")
    .innerJoin("orders as o", "o.id", "i.order_id")
    .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
    .innerJoin("product as c", "c.id", "v.product_id")
    .leftJoin("product_photo as p", (j) =>
      j.onRef("p.product_id", "=", "v.product_id").on("p.status", "=", "ready"),
    )
    .leftJoin("roast as r", "r.id", "i.roast_id")
    .distinctOn(["i.id"])
    .select([
      "i.id",
      "i.order_id",
      "i.name_snapshot",
      "i.size_snapshot",
      "i.grind",
      "i.quantity",
      "i.grams",
      "i.left_out_bags",
      "i.unit_price_cents",
      "i.roast_id",
      "r.roast_on",
      "i.roasted_on",
      "v.product_id",
      "c.best_from_day",
      "c.best_until_day",
      "p.file_key",
      NOT_FOR_THEM.as("stays"),
      sql<boolean>`(${UNSAFE} and not ${STAYED_IN_THE_SHOP})`.as("unsafe"),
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
  const records = await loadOrders(
    trx,
    now,
    rows.map((r) => r.id),
  );
  const states = await ordersNow(trx, records, now);
  const presents = rows.filter((o) => o.is_gift).map((o) => o.replaces_order_id ?? o.id);
  const gifts =
    presents.length === 0
      ? []
      : await trx.selectFrom("gift").selectAll().where("order_id", "in", presents).execute();

  return rows.flatMap((o) => {
    const gift = gifts.find((g) => g.order_id === (o.replaces_order_id ?? o.id));
    const known = shops.get(o.roastery_id);
    const shop = known && withPromised(known, o.city_rules as Partial<PromisedRules> | null);
    const state = states.get(o.id);
    if (!shop || !state) return [];
    const lines = items.filter((i) => i.order_id === o.id);
    const bags = lines.filter((i) => i.quantity > 0);
    const roastedOn = roastedOnOf(bags.map((b) => ({ roastedOn: b.roasted_on })));
    const pickupFrom = o.ready_by ?? o.pickup_from;
    const promised =
      o.arrives_from && o.arrives_until ? { from: o.arrives_from, until: o.arrives_until } : null;
    const arrives = stillArrives(
      { status: o.status, leavesOn: o.leaves_on, arrives: promised, roastedOn },
      shop.timeZone,
      now,
    );
    const stoodReady = (b: (typeof lines)[number]) =>
      isFromShelf({ roastId: b.roast_id, roastedOn: b.roasted_on });
    const forMail = (b: (typeof lines)[number], quantity: number): BagForMail => ({
      id: b.id,
      productId: b.product_id,
      fromShelf: stoodReady(b),
      isAwaited: b.roasted_on === null && b.roast_id === o.roast_id,
      stays: b.stays,
      unsafe: b.unsafe,
      roastedOn: b.roasted_on,
      best: bestOf(b.roasted_on ?? b.roast_on ?? o.roast_date, b.best_from_day, b.best_until_day),
      name: b.name_snapshot,
      size: b.size_snapshot,
      grind: b.grind,
      quantity,
      cents: b.unit_price_cents * quantity,
      photoKey: b.file_key,
    });
    return [
      {
        id: o.id,
        checkoutId: o.checkout_id,
        number: o.number,
        status: o.status,
        state,
        isNewBag: o.replaces_order_id !== null,
        userId: o.user_id,
        email: o.user_email ?? o.guest_email,
        name: o.pickup_name ?? "",
        counterName: counterNameOf(o),
        shelfPromise: o.placed_at && bags.some(stoodReady) ? shelfPromise(shop, o.placed_at) : null,
        code: o.pickup_code ?? "",
        shopId: shop.id,
        shop: shop.name,
        shopSlug: shop.slug,
        timeZone: shop.timeZone,
        today: localTime(now, shop.timeZone).day,
        get: o.fulfillment,
        roastOn: o.roast_date,
        roastedOn,
        pickupFrom,
        newTime: o.named_new_time,
        changeUntil: o.change_until,
        holdUntil: o.hold_until,
        arrives,
        isOverdue:
          ["placed", "scheduled", "roasted"].includes(o.status) &&
          (o.fulfillment === "pickup"
            ? pickupFrom !== null && pickupFrom <= now
            : promised !== null && arrives === null),
        leavesOn: o.leaves_on,
        shipTo: o.ship_to as unknown as Address | null,
        gift: gift ? { ...giftFrom(gift), waits: o.waits_for_address } : null,
        street: shop.street ?? "",
        neighborhood: shop.neighborhood?.name ?? null,
        hours: hoursFromToday(shop, localTime(now, shop.timeZone).day),
        week: shop.hours,
        closedDays: closedDaysOf(shop),
        otherDays: singleDaysOf(shop),
        placedAt: o.placed_at,
        readyAt: o.ready_at,
        gotItAt: o.fulfilled_at,
        card: o.card_last4 ? { brand: o.card_brand ?? "card", last4: o.card_last4 } : null,
        bags: bags.map((b) => forMail(b, b.quantity)),
        without: lines.filter((b) => b.left_out_bags > 0).map((b) => forMail(b, b.left_out_bags)),
        money: {
          coffee: o.subtotal_cents,
          discount: o.discount_cents,
          points: o.points_used,
          pointsWorth: o.points_cents,
          shipping: o.shipping_cents,
          tax: o.tax_cents,
          total: o.total_cents,
          shopGets: o.shop_gets ?? 0,
        },
        isTest: o.is_test,
        shipCents: shop.ships
          ? (boxPrice(shop, boxOf(bags.map((b) => ({ grams: b.grams ?? 340, quantity: b.quantity }))).grams)
              ?.price ?? null)
          : null,
        lateDays: shop.market.parcelLateDays,
        promises: promisesOf(shop.market),
      },
    ];
  });
}

const bestOf = (roastedOn: PlainDate | null, from: number | null, until: number | null) =>
  roastedOn && from !== null && until !== null
    ? { from: addDays(roastedOn, from), until: addDays(roastedOn, until) }
    : null;

type ShopPerson = { readonly userId: string; readonly email: string; readonly name: string };

/** Everybody of a team in one of these roles. What they get cannot be switched off. */
export async function shopPeople(
  trx: Scoped,
  roasteryId: string,
  roles: readonly TeamRole[],
): Promise<ShopPerson[]> {
  const rows = await trx
    .selectFrom("roastery_member as m")
    .innerJoin("auth_user as u", "u.id", "m.user_id")
    .select(["u.id", "u.email", "u.name"])
    .where("m.roastery_id", "=", roasteryId)
    .where("m.role", "in", [...roles])
    .execute();
  return rows.map((r) => ({ userId: r.id, email: r.email, name: r.name }));
}

/** Who hears of this: whoever can (`mayHear`), and wants to. Without a choice of their own `hearsAtFirst` says who does. */
export async function whoHears(trx: Scoped, roasteryId: string, topic: AlertTopic): Promise<ShopPerson[]> {
  const rows = await trx
    .selectFrom("roastery_member as m")
    .innerJoin("auth_user as u", "u.id", "m.user_id")
    .leftJoin("roastery_alert as a", (j) =>
      j
        .onRef("a.roastery_id", "=", "m.roastery_id")
        .onRef("a.user_id", "=", "m.user_id")
        .on("a.topic", "=", topic),
    )
    .select(["u.id", "u.email", "u.name", "m.role", "a.enabled"])
    .where("m.roastery_id", "=", roasteryId)
    .execute();
  return rows
    .filter(isPerson)
    .filter((r) => mayHear(topic, r.role) && (r.enabled ?? hearsAtFirst(topic, r.role)))
    .map((r) => ({ userId: r.id, email: r.email, name: r.name }));
}
