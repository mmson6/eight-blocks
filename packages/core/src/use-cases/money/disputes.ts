import { disputeMoved } from "../../books/entries";
import type { DisputeState, PaymentGateway } from "../../ports/payment-gateway";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { cents } from "../../shared/money";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import { billDisputed } from "../wholesale/bills";

// A customer went to their bank (Web 10.5, 5.32). The bank takes the money back at once and asks for proof. We answer
// once, by its date. The shop does not have to do anything, and its payout does not change.

export interface DisputeRecord {
  readonly id: string;
  readonly stripeId: string;
  readonly checkoutId: string;
  /** Only the postage that was paid later. The coffee has nothing to do with it. */
  readonly postageId: string | null;
  readonly status: "open" | "sent" | "won" | "lost" | "accepted";
  readonly amount: number;
  readonly moved: number;
  readonly respondBy: Date | null;
  /** One of us has answered it, or accepted it. */
  readonly answeredAt: Date | null;
  /** After a lost one: who carries it. null: nobody has said. */
  readonly costOn: "roastery" | "platform" | null;
}

export interface Disputes {
  /** The payment of a checkout, or of postage that was paid later, and the orders in it. */
  paymentOf(paymentId: string): Promise<{
    readonly checkoutId: string;
    readonly orderIds: readonly string[];
    /** It was for postage that was paid later, and for nothing else. */
    readonly postageId: string | null;
  } | null>;
  /** Locks it. */
  byStripeId(stripeId: string): Promise<DisputeRecord | null>;
  get(id: string): Promise<DisputeRecord>;
  add(o: {
    readonly state: DisputeState;
    readonly checkoutId: string;
    readonly orderId: string | null;
    readonly postageId: string | null;
    readonly at: Date;
  }): Promise<DisputeRecord>;
  /** What the bank says now. */
  now(id: string, state: DisputeState, at: Date): Promise<void>;
  /** Open ones that nobody has answered, and that the bank wants to hear about before this moment. */
  dueBefore(moment: Date): Promise<DisputeRecord[]>;
}

export interface DisputeDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly payments: Pick<PaymentGateway, "dispute">;
}

/** News about a dispute. We ask how it stands, so the same news twice, or in another order, changes nothing. */
export const makeDisputeNews =
  ({ unit, clock, payments }: DisputeDeps) =>
  async (disputeId: string): Promise<void> => {
    const state = await payments.dispute(disputeId);
    await unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      const before = await tx.disputes.byStripeId(disputeId);
      const payment = await tx.disputes.paymentOf(state.paymentId);
      if (!payment) {
        await billDisputed(tx, disputeId, state, at);
        return;
      }
      const { checkoutId, orderIds, postageId } = payment;
      const dispute =
        before ??
        (await tx.disputes.add({
          state,
          checkoutId,
          orderId: orderIds.length === 1 ? (orderIds[0] ?? null) : null,
          postageId,
          at,
        }));
      const moved = state.moved - dispute.moved;
      if (moved !== 0) await tx.books.write(disputeMoved(cents(moved)), { checkoutId, ref: disputeId, at });
      await tx.disputes.now(dispute.id, state, at);
      if (!before) {
        await tx.outbox.add({ kind: "alarm", about: { what: "to_check", of: "dispute", id: dispute.id } });
        for (const orderId of orderIds) {
          await tx.outbox.add({
            kind: "email",
            email: "card_dispute",
            about: { orderId, disputeId: dispute.id },
          });
        }
      } else if (
        // What we accepted ourselves is no news.
        before.status !== "accepted" &&
        before.status !== state.status &&
        (state.status === "won" || state.status === "lost")
      ) {
        await tx.outbox.add({
          kind: "alarm",
          about: { what: "dispute_over", id: dispute.id, how: state.status },
        });
      }
    });
  };

const DAY_MS = 86_400_000;
/** So many days before the bank's date we hear about it every morning. */
const DAYS_BEFORE = 3;

/** Every morning: disputes that nobody has answered. On the last day the phone rings. */
export const makeAskAboutDisputes =
  ({ unit, clock }: Pick<DisputeDeps, "unit" | "clock">) =>
  (): Promise<number> =>
    unit.run(SYSTEM, async (tx) => {
      const now = clock.now();
      const due = await tx.disputes.dueBefore(new Date(now.getTime() + DAYS_BEFORE * DAY_MS));
      for (const d of due) {
        const isLast = d.respondBy !== null && d.respondBy.getTime() - now.getTime() < DAY_MS;
        await tx.outbox.add({
          kind: "alarm",
          about: {
            what: isLast ? "dispute_last_day" : "dispute_due",
            id: d.id,
            day: now.toISOString().slice(0, 10),
          },
        });
      }
      return due.length;
    });
