import {
  type CheckoutRecord,
  type Checkouts,
  type CheckoutWish,
  canReadAtCounter,
  cents,
  NotFound,
  promisedOn,
  type Secrets,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { customerAt, customerOf } from "../customer";
import { asSystem } from "../roles";
import { freeCode } from "./pickup-code";

const UNIQUE_VIOLATION = "23505";

/**
 * Only for `eb_system`: a checkout is written by the server and never by the person who pays. What `closeOne` needs becomes the system by itself, because a
 * shop closes one, too: a coffee is sold out for a roast, and the money for a regular order is set aside already.
 */
export function checkoutStore(trx: Scoped, secrets: Secrets): Checkouts {
  return {
    async start({ person, currency, wish, at }) {
      return trx
        .insertInto("checkout")
        .values({
          user_id: person.userId,
          customer_id: person.userId ? customerOf(person.userId) : person.email && customerAt(person.email),
          currency,
          wish: JSON.stringify(wish),
          created_at: at,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
    },

    get: (id) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("checkout")
          .selectAll()
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!row) throw new NotFound("checkout");
        const customer = await trx
          .selectFrom("customer")
          .select("email")
          .where("id", "=", row.customer_id)
          .executeTakeFirst();
        return {
          id: row.id,
          status: row.status,
          person: { userId: row.user_id, email: customer?.email ?? null },
          paymentId: row.stripe_payment_intent_id,
          paying: row.paying_since && { since: row.paying_since, bankAsks: row.bank_asks },
          total: cents(row.total_cents),
          currency: row.currency,
          declines: row.declines,
          createdAt: row.created_at,
          wish: row.wish as unknown as CheckoutWish,
        } satisfies CheckoutRecord;
      }),

    async writeDrafts(id, orders, wish, addressHash) {
      const drafts = trx
        .selectFrom("orders")
        .select("id")
        .where("checkout_id", "=", id)
        .where("status", "=", "draft");
      await trx.deleteFrom("promo_redemption").where("order_id", "in", drafts).execute();
      await trx.deleteFrom("order_item").where("order_id", "in", drafts).execute();
      await trx.deleteFrom("orders").where("checkout_id", "=", id).where("status", "=", "draft").execute();

      const { number, user_id } = await trx
        .updateTable("checkout")
        .set({ wish: JSON.stringify(wish), total_cents: orders.reduce((sum, o) => sum + o.total, 0) })
        .where("id", "=", id)
        .returning(["number", "user_id"])
        .executeTakeFirstOrThrow();

      const known =
        (user_id &&
          (
            await trx
              .selectFrom("customer_profile")
              .select("name_for_counter")
              .where("user_id", "=", user_id)
              .executeTakeFirst()
          )?.name_for_counter) ||
        null;
      for (const [i, o] of orders.entries()) {
        const letter = orders.length > 1 ? `-${String.fromCharCode(65 + i)}` : "";
        const row = await trx
          .insertInto("orders")
          .values({
            checkout_id: id,
            user_id,
            roastery_id: o.shop.id,
            number: `EB-${number}${letter}`,
            fulfillment: o.get,
            part: o.part,
            roast_id: o.trip.roast?.id ?? null,
            roast_date: o.roastOn,
            change_until: o.trip.changeUntil,
            pickup_code: await freeCode(trx, secrets, o.shop.id),
            pickup_name: wish.name,
            // They have told us once how the counter reads their name.
            name_for_counter: canReadAtCounter(wish.name) ? null : known,
            ship_to:
              o.get === "shipping" && wish.address ? JSON.stringify(withoutOverruled(wish.address)) : null,
            shipping_address_hash: o.get === "shipping" ? addressHash : null,
            is_gift: wish.gift !== undefined,
            waits_for_address: Boolean(wish.gift?.ask),
            arrives_from: o.arrives?.from ?? null,
            arrives_until: o.arrives?.until ?? null,
            leaves_on: o.leavesOn,
            subtotal_cents: o.coffee,
            discount_cents: o.discount,
            points_used: o.points.points,
            points_cents: o.points.cents,
            points_earned: o.points.brings,
            shipping_cents: o.shipping,
            tax_cents: o.tax,
            tax_rate_bps: o.taxRateBps,
            postage_is_taxed: o.postageIsTaxed,
            tax_filed_by: o.shop.market.taxFiledBy,
            city_rules: JSON.stringify(promisedOn(o.shop.market)),
            total_cents: o.total,
            acquisition: o.acquisition,
            order_seq: o.orderSeq,
            fee_bps: o.fee.rateBps,
            fee_cents: o.commission,
            fee_snapshot: JSON.stringify({ ...o.fee, cardFeeCents: o.cardFee }),
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await trx
          .insertInto("order_item")
          .values(
            o.lines.map((l) => ({
              order_id: row.id,
              product_variant_id: l.wish.variantId,
              name_snapshot: l.coffee?.name ?? "",
              size_snapshot: l.size?.label ?? "",
              grams: l.size?.grams ?? null,
              grind: l.grind,
              unit_price_cents: l.price,
              quantity: l.quantity,
              roasted_on: l.take.from === "shelf" ? l.take.roastedOn : null,
              roast_id: l.take.from === "roast" ? l.take.roast.id : null,
            })),
          )
          .execute();
      }
    },

    async redeem(id, person, seen) {
      const orders = await trx
        .selectFrom("orders as o")
        .where("o.checkout_id", "=", id)
        .where("o.discount_cents", ">", 0)
        .select(["o.id", "o.roastery_id", "o.discount_cents", "o.shipping_address_hash"])
        .execute();
      if (orders.length === 0) return "done";
      const rule = await trx
        .selectFrom("promo_rule")
        .select("id")
        .where("kind", "=", "first_order_at_roastery")
        .where("active", "=", true)
        .orderBy("starts_at", "desc")
        .executeTakeFirstOrThrow();
      // Pressing "Pay" again with another card writes the same rows again.
      await trx
        .deleteFrom("promo_redemption")
        .where(
          "order_id",
          "in",
          orders.map((o) => o.id),
        )
        .execute();
      await sql`savepoint redeem`.execute(trx);
      try {
        await trx
          .insertInto("promo_redemption")
          .values(
            orders.map((o) => ({
              promo_rule_id: rule.id,
              order_id: o.id,
              roastery_id: o.roastery_id,
              user_id: person.userId,
              email: person.email,
              card_fingerprint: seen.card,
              shipping_address_hash: o.shipping_address_hash,
              amount_cents: o.discount_cents,
            })),
          )
          .execute();
        return "done";
      } catch (error) {
        if ((error as { code?: string }).code !== UNIQUE_VIOLATION) throw error;
        await sql`rollback to savepoint redeem`.execute(trx);
        return "somebody_was_faster";
      }
    },

    redeemLate: (order, ruleId, amount) =>
      asSystem(trx, async () => {
        const seen = await trx
          .selectFrom("orders as o")
          .innerJoin("checkout as c", "c.id", "o.checkout_id")
          .select(["c.card_fingerprint", "o.shipping_address_hash"])
          .where("o.id", "=", order.id)
          .executeTakeFirstOrThrow();
        await sql`savepoint redeem`.execute(trx);
        try {
          await trx
            .insertInto("promo_redemption")
            .values({
              promo_rule_id: ruleId,
              order_id: order.id,
              roastery_id: order.shop.id,
              user_id: order.person.userId,
              email: order.person.email,
              card_fingerprint: seen.card_fingerprint,
              shipping_address_hash: seen.shipping_address_hash,
              amount_cents: amount,
            })
            .execute();
          return true;
        } catch (error) {
          if ((error as { code?: string }).code !== UNIQUE_VIOLATION) throw error;
          await sql`rollback to savepoint redeem`.execute(trx);
          return false;
        }
      }),

    giveBackDiscountOf: (orderId, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("promo_redemption")
          .set({ given_back_at: at })
          .where("order_id", "=", orderId)
          .where("given_back_at", "is", null)
          .execute();
      }),

    giveBackDiscounts: (id, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("promo_redemption")
          .set({ given_back_at: at })
          .where("given_back_at", "is", null)
          .where("order_id", "in", trx.selectFrom("orders").select("id").where("checkout_id", "=", id))
          .execute();
      }),

    async setPayment(id, change) {
      await trx
        .updateTable("checkout")
        .set({
          stripe_payment_intent_id: change.paymentId,
          ...(change.card === undefined
            ? {}
            : {
                card_fingerprint: change.card.fingerprint,
                card_brand: change.card.brand,
                card_last4: change.card.last4,
              }),
          declines: change.declines,
          ...(change.paying === undefined
            ? {}
            : { paying_since: change.paying?.since ?? null, bank_asks: change.paying?.bankAsks ?? false }),
        })
        .where("id", "=", id)
        .execute();
    },

    setStatus: (id, status, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("checkout")
          .set({
            status,
            paying_since: null,
            bank_asks: false,
            ...(status === "paid" ? { paid_at: at, wish: null } : {}),
          })
          .where("id", "=", id)
          .execute();
      }),

    async unfinished({ before, pressed }) {
      const rows = await trx
        .selectFrom("checkout")
        .select(["id", "stripe_payment_intent_id"])
        .where("status", "=", "open")
        .where("created_at", "<", before)
        .where((e) => e.or([e("paying_since", "is", null), e("paying_since", "<", pressed)]))
        // The one of a regular order waits until orders close.
        .where((e) =>
          e.not(
            e.exists(
              e
                .selectFrom("subscription_turn as t")
                .select("t.id")
                .whereRef("t.checkout_id", "=", "checkout.id"),
            ),
          ),
        )
        .orderBy("created_at")
        .limit(100)
        .execute();
      return rows.map((r) => ({ id: r.id, paymentId: r.stripe_payment_intent_id }));
    },

    async inTheAir(before) {
      return trx
        .selectFrom("checkout")
        .select(["id", "stripe_payment_intent_id as paymentId"])
        .where("status", "=", "open")
        .where("paying_since", "<", before)
        .orderBy("paying_since")
        .limit(100)
        .execute();
    },

    async openOf(userId) {
      const rows = await trx
        .selectFrom("checkout")
        .select((e) => [
          "id",
          "stripe_payment_intent_id",
          "paying_since",
          e
            .exists(
              e
                .selectFrom("subscription_turn as t")
                .select("t.id")
                .whereRef("t.checkout_id", "=", "checkout.id"),
            )
            .as("is_turn"),
        ])
        .where("user_id", "=", userId)
        .where("status", "=", "open")
        .orderBy("id")
        .forNoKeyUpdate()
        .execute();
      return rows.map((r) => ({
        id: r.id,
        paymentId: r.stripe_payment_intent_id,
        isPaying: r.paying_since !== null,
        isTurn: Boolean(r.is_turn),
      }));
    },

    async rememberWhoBrought(checkoutId, at) {
      // "platform" is written down too, so a code scanned later does not change who brought this customer.
      await sql`
        insert into customer_roastery_link (roastery_id, customer_id, source, first_touch_at, locked_at)
        select distinct on (o.roastery_id) o.roastery_id, o.customer_id,
               case when o.acquisition = 'platform' then 'platform'
                    else coalesce(c.wish #>> array['cameFrom', o.roastery_id::text], 'roastery_link') end,
               ${at}::timestamptz, ${at}::timestamptz
        from orders o join checkout c on c.id = o.checkout_id
        where o.checkout_id = ${checkoutId} and not o.is_test and o.customer_id is not null
        on conflict do nothing`.execute(trx);
      await sql`
        update customer_roastery_link l set locked_at = ${at}::timestamptz
        from orders o
        where o.checkout_id = ${checkoutId} and l.roastery_id = o.roastery_id and l.customer_id = o.customer_id
          and l.locked_at is null`.execute(trx);
    },
  };
}

function withoutOverruled(address: NonNullable<CheckoutWish["address"]>) {
  const { overruled: _, ...rest } = address;
  return rest;
}
