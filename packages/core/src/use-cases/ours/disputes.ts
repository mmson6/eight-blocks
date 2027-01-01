import type { DisputeProof, PaymentGateway } from "../../ports/payment-gateway";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { disputeNow } from "../../problems/dispute-now";
import { type ProofStrength, proofOf } from "../../problems/proof";
import type { Clock } from "../../shared/clock";
import type { Cents } from "../../shared/money";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { endAtTheBank, givePostageBack, whatIsLeft } from "../orders/money-back";
import type { Tx } from "../tx";
import type { Us } from "./log";

// A customer went to the bank, and one of us answers or accepts it (Web 10.5). The bank takes one answer, so a person reads
// every word before it goes out. The row comes first, and the worker tells Stripe.

/** What we know about one order of a payment that is disputed. */
export interface OrderFacts {
  readonly number: string;
  readonly shop: string;
  readonly timeZone: string;
  readonly get: "pickup" | "shipping";
  /** "1 Ethiopia Guji Hambela, 12 oz, whole bean" */
  readonly bags: readonly string[];
  readonly paid: Cents;
  readonly refunded: Cents;
  readonly pickupAt: string | null;
  readonly handedOver: {
    readonly at: Date;
    /** First name and last name of who stood at the counter. */
    readonly by: string | null;
    readonly how: "code" | "qr" | "name" | null;
  } | null;
  /** When the email "Picked up. Not you?" went out. */
  readonly toldAt: Date | null;
  readonly saidNotMe: boolean;
  readonly shipped: {
    readonly to: string;
    readonly carrier: string;
    readonly trackingNumber: string;
    readonly at: Date | null;
    readonly deliveredAt: Date | null;
  } | null;
  /** They told us before the bank did, and nothing has solved it yet. */
  readonly openReport: boolean;
}
export interface DisputeFacts {
  readonly number: string;
  readonly paidAt: Date;
  readonly total: Cents;
  readonly card: string | null;
  readonly customer: { readonly name: string | null; readonly email: string | null };
  /** Their bank's word: "product_not_received". */
  readonly reason: string;
  readonly orders: readonly OrderFacts[];
}

/** So long somebody has to press "That was not me". After it, silence says something. */
const SILENT_AFTER_MS = 86_400_000;

/** Our proof is as strong as the weakest order in the payment. */
export function strengthOf(facts: DisputeFacts, now: Date): ProofStrength {
  const each = facts.orders.map((o) =>
    proofOf({
      handedOverBy: o.handedOver?.how ?? null,
      toldAndSilent:
        o.toldAt !== null && !o.saidNotMe && now.getTime() - o.toldAt.getTime() >= SILENT_AFTER_MS,
      delivered: o.shipped?.deliveredAt != null,
      openReport: o.openReport,
    }),
  );
  return each.includes("weak") || each.length === 0 ? "weak" : each.includes("fair") ? "fair" : "strong";
}

export interface OurDisputes {
  facts(disputeId: string): Promise<DisputeFacts>;
  answered(
    id: string,
    o: { readonly proof: DisputeProof; readonly by: string; readonly at: Date },
  ): Promise<void>;
  accepted(id: string, o: { readonly by: string; readonly at: Date }): Promise<void>;
  /** What is to be sent: our answer, or that we accept it. Null: nothing, or they have it already. */
  toSend(id: string): Promise<{
    readonly stripeId: string;
    readonly what: { readonly proof: DisputeProof } | "accept";
  } | null>;
  costOn(id: string, on: "roastery" | "platform"): Promise<void>;
  /** The payment of this checkout lies with a bank, or went there for good. `postageId`: not that one, but the postage that was paid later. */
  isWithBank(checkoutId: string, postageId?: string): Promise<boolean>;
}

export interface OurDisputeDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

export function makeOurDisputes({ unit, clock }: OurDisputeDeps) {
  /** Open, not answered yet, and still in time. */
  const open = async (tx: Tx, id: string, now: Date) => {
    const d = await tx.disputes.get(id);
    const { is } = disputeNow(d);
    if (is !== "open") throw new Refused("changed_meanwhile", { is });
    return { ...d, isLate: d.respondBy !== null && d.respondBy <= now };
  };
  return {
    /** "Send this proof". `text` is what one of us has read, and perhaps changed. */
    answer: (us: Us, id: string, text: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const d = await open(tx, id, now);
        if (d.isLate || d.respondBy === null) throw new Refused("too_late");
        if (text.trim().length < 20) throw new Refused("invalid_request", { field: "text" });
        const facts = await tx.ourDisputes.facts(id);
        const box = facts.orders.find((o) => o.shipped)?.shipped ?? null;
        await tx.ourDisputes.answered(id, {
          proof: {
            customerName: facts.customer.name,
            customerEmail: facts.customer.email,
            product: facts.orders.flatMap((o) => o.bags).join("; "),
            shipped: box && {
              to: box.to,
              carrier: box.carrier,
              trackingNumber: box.trackingNumber,
              on: box.at?.toISOString().slice(0, 10) ?? null,
            },
            text: text.trim(),
          },
          by: us.email,
          at: now,
        });
        await tx.outbox.add({ kind: "dispute", about: { disputeId: id } });
        await tx.ourLog.write({
          by: us.email,
          what: "dispute_answered",
          about: { kind: "dispute", id },
          after: { number: facts.number, cents: d.amount, proof: strengthOf(facts, now) },
          at: now,
        });
      }),

    /** "Accept the loss": the customer keeps the money, and there is no second fee. */
    accept: (us: Us, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const d = await open(tx, id, now);
        const facts = await tx.ourDisputes.facts(id);
        await tx.ourDisputes.accepted(id, { by: us.email, at: now });
        await tx.outbox.add({ kind: "dispute", about: { disputeId: id } });
        await tx.ourLog.write({
          by: us.email,
          what: "dispute_accepted",
          about: { kind: "dispute", id },
          after: { number: facts.number, cents: d.amount },
          at: now,
        });
      }),

    /**
     * It is lost, and somebody was at fault. The shop: the sale of this order is undone, as after a refund. We: it stays
     * with us. The two fees of Stripe are always ours.
     */
    costOn: (
      us: Us,
      id: string,
      o:
        | { readonly on: "platform" }
        | { readonly on: "roastery"; readonly order: string; readonly because: string },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const d = await tx.disputes.get(id);
        const state = disputeNow(d);
        if (state.is !== "lost" && state.is !== "accepted")
          throw new Refused("too_late", { why: "not_lost" });
        if (state.carriedBy) throw new Refused("changed_meanwhile");
        const orders = (await tx.orders.ofCheckout(d.checkoutId)).filter((x) => !x.isTest);
        const atFault = o.on === "roastery" ? orders.find((x) => x.number === o.order && !x.newBag) : null;
        if (atFault === undefined) throw new Refused("invalid_request", { field: "order" });
        if (atFault && !d.postageId && (await whatIsLeft(tx, atFault)).inAll <= 0)
          throw new Refused("too_late", { why: "nothing_left" });
        const ids: string[] = [];
        for (const order of orders) {
          const undoesSale = atFault !== null && (order.newBag?.forOrderId ?? order.id) === atFault.id;
          const how = { undoesSale, by: us.email, now };
          // The postage that was paid later is a payment of its own: the coffee goes on. Otherwise the bank gave back the whole payment.
          if (d.postageId) {
            const postage = { ...how, reason: "dispute", only: d.postageId, byTheirBank: true } as const;
            const { refundIds } = await givePostageBack(tx, order, postage);
            ids.push(...refundIds);
            if (refundIds.length > 0) await tx.orders.labelIsOn(order.id, o.on);
          } else ids.push(...(await endAtTheBank(tx, order, how)));
        }
        let taken = 0;
        for (const ref of ids)
          for (const { lines } of await tx.books.entries({ ref, kinds: ["dispute"] }))
            taken += lines.reduce((n, l) => (l.account === "roastery_payable" ? n + l.amount : n), 0);
        await tx.ourDisputes.costOn(id, o.on);
        await tx.ourLog.write({
          by: us.email,
          what: "dispute_cost",
          about: { kind: "dispute", id },
          after: { on: o.on, ...(o.on === "roastery" ? { order: o.order, cents: taken } : {}) },
          because: o.on === "roastery" ? o.because : null,
          at: now,
        });
      }),
  };
}

/** The worker tells Stripe what one of us decided. Twice is once: Stripe takes one answer. */
export const makeSendDispute =
  ({ unit, payments }: { readonly unit: UnitOfWork<Tx>; readonly payments: PaymentGateway }) =>
  async (id: string): Promise<void> => {
    const d = await unit.run(SYSTEM, (tx) => tx.ourDisputes.toSend(id));
    if (!d) return;
    if (d.what === "accept") await payments.acceptDispute(d.stripeId);
    else await payments.answerDispute(d.stripeId, d.what.proof);
  };
