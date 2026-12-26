import { refundCameBack, refundOtherWay } from "../../books/entries";
import type { PaymentGateway, PaymentNews } from "../../ports/payment-gateway";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { Us } from "../ours/log";
import type { Tx } from "../tx";

export interface RefundDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly payments: Pick<PaymentGateway, "refund">;
}

/**
 * The worker's part: asks the payment company for one refund that was decided before. The key is our own row, so asking
 * twice sends the money once. If they are silent, the row stays "waiting" and the worker comes back.
 */
export const makeSendRefund =
  ({ unit, clock, payments }: RefundDeps) =>
  async (refundId: string): Promise<void> => {
    const refund = await unit.run(SYSTEM, (tx) => tx.refunds.get(refundId));
    if (refund.status !== "waiting" || !refund.paymentId) return;
    const answer = await payments.refund({
      key: refund.id,
      paymentId: refund.paymentId,
      amount: refund.amount,
    });
    await unit.run(SYSTEM, async (tx) => {
      await tx.refunds.sent(refund.id, answer.id);
      if (answer.status === "failed") await failed(tx, answer.id, refund.id, clock.now());
    });
  };

/** What the payment company says about it later: it arrived, or the card is closed and the money came back to us. */
export const makeSettleRefund =
  ({ unit, clock }: Omit<RefundDeps, "payments">) =>
  (news: Extract<PaymentNews, { kind: "refund" }>): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      if (news.status === "arrived") await tx.refunds.arrived(news.refundId, news.ourId);
      else await failed(tx, news.refundId, news.ourId, clock.now());
    });

/** The customer still has a right to the money. One of us pays it another way (docs/FLOWS.md, part 4). */
async function failed(tx: Tx, stripeRefundId: string, ourId: string | null, now: Date): Promise<void> {
  const refund = await tx.refunds.failed(stripeRefundId, ourId, now);
  if (!refund) return;
  await tx.books.write(refundCameBack(refund.amount), {
    orderId: refund.orderId,
    checkoutId: refund.checkoutId,
    ref: refund.id,
    at: now,
  });
  await tx.outbox.add({ kind: "alarm", about: { what: "refund_failed", refundId: refund.id } });
  await tx.outbox.add({ kind: "email", email: "refund", about: { refundId: refund.id, failed: "yes" } });
}

/**
 * One of us has paid what came back: a check, a transfer, another card. `how` is for the customer, who reads it in the email and at
 * the order (Web 10.3).
 */
export const makeRefundOtherWay =
  ({ unit, clock }: Omit<RefundDeps, "payments">) =>
  (us: Us, refundId: string, how: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const at = clock.now();
      const refund = await tx.refunds.get(refundId);
      if (!(await tx.refunds.otherWay(refund.id, { by: us.email, how: how.trim(), at })))
        throw new Refused("too_late");
      await tx.books.write(refundOtherWay(refund.amount), {
        orderId: refund.orderId,
        checkoutId: refund.checkoutId,
        ref: refund.id,
        at,
      });
      const order = await tx.orders.get({ id: refund.orderId });
      await tx.ourLog.write({
        by: us.email,
        what: "refund_other_way",
        about: { kind: "order", id: order.number },
        after: { cents: refund.amount },
        because: how.trim(),
        at,
      });
      await tx.outbox.add({ kind: "email", email: "refund", about: { refundId: refund.id, paid: "yes" } });
    });
