import {
  type Address,
  ChangedMeanwhile,
  cents,
  NotFound,
  type PostageBecause,
  type PostagePayments,
  type RefundRecord,
  type Refunds,
} from "@eightblocks/core";
import { type ExpressionBuilder, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { DB } from "../schema";

/** By their number, or by ours if the news was faster than the answer to our own question. */
const named = (e: ExpressionBuilder<DB, "refund">, stripeId: string, ourId: string | null) =>
  ourId
    ? e.or([e("id", "=", ourId), e("stripe_refund_id", "=", stripeId)])
    : e("stripe_refund_id", "=", stripeId);

export function refundStore(trx: Scoped): Refunds {
  const read = async (by: "id" | "stripe_refund_id", value: string): Promise<RefundRecord | null> => {
    const r = await trx
      .selectFrom("refund as f")
      .innerJoin("orders as o", "o.id", "f.order_id")
      .innerJoin("checkout as c", "c.id", "o.checkout_id")
      .leftJoin("postage_payment as p", "p.id", "f.postage_payment_id")
      .select([
        "f.id",
        "f.order_id",
        "o.checkout_id",
        "f.amount_cents",
        "f.status",
        "f.postage_payment_id",
        "p.stripe_payment_intent_id as postage_intent",
        "c.stripe_payment_intent_id as first_intent",
      ])
      .where(`f.${by}`, "=", value)
      .executeTakeFirst();
    return r
      ? {
          id: r.id,
          orderId: r.order_id,
          checkoutId: r.checkout_id,
          amount: cents(r.amount_cents),
          status: r.status,
          paymentId: r.postage_payment_id ? r.postage_intent : r.first_intent,
        }
      : null;
  };
  return {
    given: (orderId) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("refund")
          .select([
            sql<number>`coalesce(sum(coffee_cents), 0)`.as("coffee"),
            sql<number>`coalesce(sum(coffee_cents) filter (where new_bag_id is null), 0)`.as("itself"),
            sql<number>`coalesce(sum(ours_cents), 0)`.as("ours"),
            sql<number>`coalesce(sum(tax_cents), 0)`.as("tax"),
            sql<number>`coalesce(sum(shipping_cents), 0)`.as("postage"),
            sql<number>`coalesce(sum(coffee_cents) filter (where undoes_sale), 0)`.as("undone"),
            sql<number>`coalesce(sum(fee_back_cents), 0)`.as("commission"),
            sql<number>`coalesce(sum(card_fee_back_cents), 0)`.as("cardFee"),
          ])
          .where("order_id", "=", orderId)
          .where("postage_payment_id", "is", null)
          .executeTakeFirstOrThrow();
        return {
          coffee: cents(r.coffee),
          forItself: cents(r.itself),
          ours: cents(r.ours),
          tax: cents(r.tax),
          postage: cents(r.postage),
          undone: { coffee: cents(r.undone), commission: cents(r.commission), cardFee: cents(r.cardFee) },
        };
      }),

    givenForNewBag: (orderId) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("refund")
          .select(sql<number>`coalesce(sum(coffee_cents), 0)`.as("coffee"))
          .where("new_bag_id", "=", orderId)
          .executeTakeFirstOrThrow();
        return cents(r.coffee);
      }),

    add: (r) =>
      asSystem(trx, () =>
        trx
          .insertInto("refund")
          .values({
            order_id: r.orderId,
            problem_report_id: r.reportId,
            postage_payment_id: r.postagePaymentId,
            amount_cents: r.parts.amount,
            coffee_cents: r.parts.coffee,
            ours_cents: r.parts.ours,
            tax_cents: r.parts.tax,
            shipping_cents: r.parts.shipping,
            reason: r.reason,
            undoes_sale: r.undoesSale,
            fee_back_cents: r.commissionBack,
            card_fee_back_cents: r.cardFeeBack,
            postage_on_shop_cents: r.postageOnShop,
            statement_by: r.statementBy,
            created_by: r.by,
            created_at: r.at,
            look: r.look,
            new_bag_id: r.newBagId ?? null,
            status: r.byTheirBank ? "by_their_bank" : "waiting",
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      ),

    get: (id) =>
      asSystem(trx, async () => {
        const r = await read("id", id);
        if (!r) throw new NotFound("refund");
        return r;
      }),

    sent: (id, stripeId) =>
      asSystem(trx, async () => {
        await trx.updateTable("refund").set({ stripe_refund_id: stripeId }).where("id", "=", id).execute();
        // News can be faster than the answer to our own question.
        await trx
          .updateTable("refund")
          .set({ status: "sent" })
          .where("id", "=", id)
          .where("status", "=", "waiting")
          .execute();
      }),

    arrived: (stripeId, ourId) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("refund")
          .set({ status: "arrived", stripe_refund_id: stripeId })
          .where((e) => named(e, stripeId, ourId))
          .where("status", "in", ["waiting", "sent"])
          .execute();
      }),

    failed: (stripeId, ourId, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("refund")
          .set({ status: "failed", stripe_refund_id: stripeId, came_back_at: at })
          .where((e) => named(e, stripeId, ourId))
          .where("status", "!=", "failed")
          .executeTakeFirst();
        return done.numUpdatedRows === 1n ? read("stripe_refund_id", stripeId) : null;
      }),

    otherWay: (id, { by, how, at }) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("refund")
          .set({ other_way_at: at, other_way_by: by, other_way_how: how })
          .where("id", "=", id)
          .where("status", "=", "failed")
          .where("other_way_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),
  };
}

export function postageStore(trx: Scoped): PostagePayments {
  return {
    open: (o) =>
      asSystem(trx, async () => {
        // An earlier try that was never paid makes room for this one.
        await trx
          .updateTable("postage_payment")
          .set({ status: "failed" })
          .where("order_id", "=", o.orderId)
          .where("status", "=", "open")
          .where("stripe_payment_intent_id", "is", null)
          .execute();
        const other = await trx
          .selectFrom("postage_payment")
          .select("id")
          .where("order_id", "=", o.orderId)
          .where("status", "=", "open")
          .executeTakeFirst();
        if (other) throw new ChangedMeanwhile("Somebody is paying the postage in another window, and it");
        return trx
          .insertInto("postage_payment")
          .values({
            order_id: o.orderId,
            because: o.because,
            ship_to: JSON.stringify(o.shipTo),
            amount_cents: o.amount,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
      }),

    get: (id) =>
      asSystem(trx, async () => {
        const p = await trx
          .selectFrom("postage_payment")
          .selectAll()
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!p) throw new NotFound("postage payment");
        return {
          id: p.id,
          orderId: p.order_id,
          because: (p.because === "changed" ? "ship_instead" : p.because) as PostageBecause,
          shipTo: p.ship_to as unknown as Address,
          amount: cents(p.amount_cents),
          status: p.status,
        };
      }),

    openOf: (orderId) =>
      asSystem(trx, async () => {
        const p = await trx
          .selectFrom("postage_payment")
          .select(["id", "stripe_payment_intent_id as paymentId", "created_at as since"])
          .where("order_id", "=", orderId)
          .where("status", "=", "open")
          .orderBy("created_at", "desc")
          .executeTakeFirst();
        return p ?? null;
      }),

    setPayment: (id, paymentId) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("postage_payment")
          .set({ stripe_payment_intent_id: paymentId })
          .where("id", "=", id)
          .execute();
      }),

    paid: (id, paymentId, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("postage_payment")
          .set({ status: "paid", paid_at: at, stripe_payment_intent_id: paymentId })
          .where("id", "=", id)
          .execute();
      }),

    failed: (id) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("postage_payment")
          .set({ status: "failed" })
          .where("id", "=", id)
          .where("status", "=", "open")
          .execute();
      }),

    unfinished: (before) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("postage_payment")
          .select(["id", "stripe_payment_intent_id"])
          .where("status", "=", "open")
          .where("created_at", "<", before)
          .limit(100)
          .execute();
        return rows.map((r) => ({ id: r.id, paymentId: r.stripe_payment_intent_id }));
      }),

    paidFor: (orderId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("postage_payment as p")
          .select((e) => [
            "p.id",
            "p.amount_cents",
            e
              .selectFrom("refund as f")
              .select(sql<number>`coalesce(sum(f.shipping_cents), 0)`.as("back"))
              .whereRef("f.postage_payment_id", "=", "p.id")
              .as("back"),
          ])
          .where("p.order_id", "=", orderId)
          .where("p.status", "=", "paid")
          .execute();
        return rows.map((r) => ({ id: r.id, left: cents(r.amount_cents - (r.back ?? 0)) }));
      }),
  };
}
