import {
  type Address,
  type CarriedByShop,
  cents,
  type DisputeFacts,
  type DisputeProof,
  NotFound,
  type OrderFacts,
  type OurBoxes,
  type OurDisputes,
  type OurProblems,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

// What one of us decides about a problem, a dispute and a lost box (Web 10.5, 10.6, 10.25, 10.27).

export function ourProblemStore(trx: Scoped): OurProblems {
  return {
    carriedByShop: (reportId) =>
      asSystem(trx, async () => {
        const refunds = await trx
          .selectFrom("refund")
          .select(["id", "order_id"])
          .where("problem_report_id", "=", reportId)
          // A new bag that was wrong as well: the first sale stands, and what the shop had got for the new one went back with this refund.
          .where(
            sql<boolean>`(undoes_sale or exists (select 1 from journal_entry j where j.ref = refund.id::text and j.kind = 'new_bag'))`,
          )
          .orderBy("created_at")
          .execute();
        const { rows } = await sql<{ orderId: string; price: number; got: number }>`
          select o.id as "orderId", coalesce(t.amount_cents, 0) as got,
            (select sum(i.unit_price_cents * i.quantity) from order_item i where i.order_id = o.id) as price
          from orders o left join order_transfer t on t.order_id = o.id
          where o.replaces_report_id = ${reportId} and o.new_bag_on = 'roastery'
            and o.status not in ('cancelled', 'refunded')`.execute(trx);
        return {
          refunds: refunds.map((r) => ({ id: r.id, orderId: r.order_id })),
          newBags: rows.map((b) => ({ orderId: b.orderId, price: cents(b.price), got: cents(b.got) })),
        };
      }),

    carryInstead: (reportId, carried: CarriedByShop) =>
      asSystem(trx, async () => {
        if (carried.refunds.length > 0) {
          await trx
            .updateTable("refund")
            .set({
              undoes_sale: false,
              fee_back_cents: 0,
              card_fee_back_cents: 0,
              postage_on_shop_cents: 0,
            })
            .where(
              "id",
              "in",
              carried.refunds.map((r) => r.id),
            )
            .execute();
        }
        for (const bag of carried.newBags) {
          await trx
            .updateTable("orders")
            .set({ new_bag_on: "platform" })
            .where("id", "=", bag.orderId)
            .execute();
          await trx
            .updateTable("order_transfer")
            .set({ amount_cents: bag.price })
            .where("order_id", "=", bag.orderId)
            .execute();
        }
        await trx
          .updateTable("problem_report")
          .set({ cost_on: "platform" })
          .where("id", "=", reportId)
          .execute();
      }),

    settle: (reportId, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("problem_report")
          .set({
            shop_settled_at: o.at,
            shop_was_right: o.shopWasRight,
            shop_settled_text: o.text,
            shop_settled_cents: o.back,
            shop_settled_by: o.by,
          })
          .where("id", "=", reportId)
          .execute();
      }),

    spokeWith: (reportId, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("problem_report")
          .set({ first_answer_at: at })
          .where("id", "=", reportId)
          .where("first_answer_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    closeStop: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("batch_stop")
          .set({ closed_at: o.at, closed_by: o.by, cause: o.cause })
          .where("id", "=", id)
          .execute();
      }),

    toldAuthority: (id, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("batch_stop")
          .set({ authority_told_at: at })
          .where("id", "=", id)
          .where("authority_told_at", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),
  };
}

interface FactRow {
  readonly number: string;
  readonly person: string | null;
  readonly shop: string;
  readonly timeZone: string;
  readonly get: "pickup" | "shipping";
  readonly bags: string[];
  readonly paid: number;
  readonly refunded: number;
  readonly pickupAt: string | null;
  readonly handedOverAt: Date | null;
  readonly handedOverBy: string | null;
  readonly handedOverHow: "code" | "qr" | "name" | null;
  readonly toldAt: Date | null;
  readonly saidNotMe: boolean;
  readonly shipTo: Address | null;
  readonly carrier: string | null;
  readonly trackingNumber: string | null;
  readonly scannedAt: Date | null;
  readonly deliveredAt: Date | null;
  readonly openReport: boolean;
}

export function ourDisputeStore(trx: Scoped): OurDisputes {
  return {
    facts: (disputeId) =>
      asSystem(trx, async (): Promise<DisputeFacts> => {
        const c = await trx
          .selectFrom("bank_dispute as d")
          .innerJoin("checkout as c", "c.id", "d.checkout_id")
          .leftJoin("auth_user as u", "u.id", "c.user_id")
          .leftJoin("customer as k", "k.id", "c.customer_id")
          .select([
            "d.reason",
            "d.created_at as disputed_at",
            "c.id",
            "c.number",
            "c.paid_at",
            "c.total_cents",
            "c.card_brand",
            "c.card_last4",
            "u.name",
            "k.email",
          ])
          .where("d.id", "=", disputeId)
          .executeTakeFirst();
        if (!c?.paid_at) throw new NotFound("dispute");
        const { rows } = await sql<FactRow>`
          select o.number, coalesce(o.pickup_name, o.ship_to ->> 'recipient') as person, r.name as shop, r.timezone as "timeZone", o.fulfillment as get, o.total_cents as paid,
            array(select i.quantity + i.left_out_bags || ' ' || i.name_snapshot || ', ' || i.size_snapshot || ', ' || replace(i.grind, '_', ' ')
                  from order_item i where i.order_id = o.id order by i.id) as bags,
            coalesce((select sum(f.amount_cents) from refund f
                      where f.order_id = o.id and (f.status <> 'failed' or f.other_way_at is not null)), 0) as refunded,
            (select concat_ws(', ', l.street, l.city) from listing l where l.roastery_id = r.id limit 1) as "pickupAt",
            h.occurred_at as "handedOverAt", h.proof as "handedOverHow",
            (select nullif(u.name, '') from auth_user u where u.id = h.actor_user_id) as "handedOverBy",
            (select min(m.created_at) from message_sent m
             where m.order_id = o.id and m.template = 'picked_up' and m.bounced_at is null) as "toldAt",
            exists (select 1 from problem_report x
                    where x.order_id = o.id and x.reason = 'given_to_someone_else') as "saidNotMe",
            o.ship_to as "shipTo", s.carrier, s.tracking_number as "trackingNumber", s.first_scan_at as "scannedAt",
            s.delivered_at as "deliveredAt",
            exists (select 1 from problem_report x where x.order_id = o.id and x.created_at < ${c.disputed_at}
                    and x.status in ('open', 'second_look', 'calling', 'waits_for_shop', 'declined')) as "openReport"
          from orders o join roastery r on r.id = o.roastery_id
          left join lateral (select e.occurred_at, e.proof, e.actor_user_id from order_event e
                             where e.order_id = o.id and e.kind = 'handed_over' order by e.occurred_at desc limit 1) h on true
          left join lateral (select x.* from shipment x where x.order_id = o.id and x.status <> 'cancelled'
                             order by x.created_at desc limit 1) s on true
          where o.checkout_id = ${c.id} and o.status not in ('draft', 'cancelled') and o.replaces_order_id is null
          order by o.number`.execute(trx);
        const orders = rows.map(
          (o): OrderFacts => ({
            number: o.number,
            shop: o.shop,
            timeZone: o.timeZone,
            get: o.get,
            bags: o.bags,
            paid: cents(o.paid),
            refunded: cents(o.refunded),
            pickupAt: o.get === "pickup" ? o.pickupAt : null,
            handedOver: o.handedOverAt && {
              at: o.handedOverAt,
              by: o.handedOverBy,
              how: o.handedOverHow,
            },
            toldAt: o.toldAt,
            saidNotMe: o.saidNotMe,
            shipped:
              o.trackingNumber && o.shipTo
                ? {
                    to: [
                      o.shipTo.recipient,
                      o.shipTo.street,
                      o.shipTo.unit,
                      `${o.shipTo.city}, ${o.shipTo.region} ${o.shipTo.postalCode}`,
                    ]
                      .filter(Boolean)
                      .join(", "),
                    carrier: o.carrier ?? "USPS",
                    trackingNumber: o.trackingNumber,
                    at: o.scannedAt,
                    deliveredAt: o.deliveredAt,
                  }
                : null,
            openReport: o.openReport,
          }),
        );
        return {
          number: `EB-${c.number}`,
          paidAt: c.paid_at,
          total: cents(c.total_cents),
          card: c.card_last4 ? `${c.card_brand ?? "card"} ${c.card_last4}` : null,
          customer: {
            name: c.name || (rows.find((o) => o.person)?.person ?? null),
            email: c.email,
          },
          reason: c.reason,
          orders,
        };
      }),

    answered: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("bank_dispute")
          .set({
            evidence: JSON.stringify(o.proof satisfies DisputeProof),
            answered_by: o.by,
            answered_at: o.at,
          })
          .where("id", "=", id)
          .execute();
      }),

    accepted: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("bank_dispute")
          .set({ status: "accepted", answered_by: o.by, answered_at: o.at })
          .where("id", "=", id)
          .execute();
      }),

    toSend: (id) =>
      asSystem(trx, async () => {
        const d = await trx
          .selectFrom("bank_dispute")
          .select(["stripe_dispute_id", "status", "evidence", "answered_at"])
          .where("id", "=", id)
          .executeTakeFirst();
        if (!d?.answered_at) return null;
        if (d.status === "accepted") return { stripeId: d.stripe_dispute_id, what: "accept" };
        const proof = d.evidence as unknown as Partial<DisputeProof>;
        // Stripe had it already: the bank decides, or it is over. To give up is another word than to have nothing to say.
        return d.status === "open" && proof.text
          ? { stripeId: d.stripe_dispute_id, what: { proof: proof as DisputeProof } }
          : null;
      }),

    costOn: (id, on) =>
      asSystem(trx, async () => {
        await trx.updateTable("bank_dispute").set({ cost_on: on }).where("id", "=", id).execute();
      }),

    isWithBank: (checkoutId, postageId) =>
      asSystem(trx, async () => {
        const d = await trx
          .selectFrom("bank_dispute")
          .select("id")
          .where("checkout_id", "=", checkoutId)
          .where("postage_payment_id", "is not distinct from", postageId ?? null)
          .where("status", "!=", "won")
          .executeTakeFirst();
        return d !== undefined;
      }),
  };
}

export function ourBoxStore(trx: Scoped): OurBoxes {
  return {
    claim: (id) =>
      asSystem(trx, async () => {
        const c = await trx
          .selectFrom("carrier_claim as c")
          .innerJoin("shipment as s", "s.id", "c.shipment_id")
          .innerJoin("orders as o", "o.id", "s.order_id")
          .selectAll("c")
          .select(["o.id as order_id", "o.number", "o.checkout_id"])
          .where("c.id", "=", id)
          .forNoKeyUpdate("c")
          .executeTakeFirst();
        if (!c) throw new NotFound("claim");
        return {
          id: c.id,
          number: c.number,
          orderId: c.order_id,
          checkoutId: c.checkout_id,
          worth: cents(c.worth_cents),
          from: c.can_send_from,
          until: c.send_until,
          sentAt: c.sent_at,
          answer: c.answer,
        };
      }),
    sent: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("carrier_claim")
          .set({ sent_at: o.at, sent_by: o.by })
          .where("id", "=", id)
          .execute();
      }),
    answered: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("carrier_claim")
          .set({ answer: o.paid === null ? "refused" : "paid", paid_cents: o.paid, answered_at: o.at })
          .where("id", "=", id)
          .execute();
      }),
  };
}
