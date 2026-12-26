import type { PaymentGateway } from "../../ports/payment-gateway";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";

/** The payment company tries again by itself for days. After half an hour something is wrong with the way to us. */
const LATE_MINUTES = 30;

/**
 * Every hour: does their news still reach us? What somebody paid we find out by asking, but a customer who goes to the bank, or a payout
 * that comes back, is told to us once, and has a last day.
 */
export function makeAskForLostNews({
  unit,
  clock,
  payments,
}: {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly payments: Pick<PaymentGateway, "undelivered">;
}): () => Promise<number> {
  return async () => {
    const now = clock.now();
    const lost = await payments.undelivered(new Date(now.getTime() - LATE_MINUTES * 60_000));
    if (lost === 0) return 0;
    await unit.run(SYSTEM, async (tx) => {
      const day = now.toISOString().slice(0, 10);
      if (await tx.once(`no_news:${day}`))
        await tx.outbox.add({ kind: "alarm", about: { what: "no_news", many: String(lost), day } });
    });
    return lost;
  };
}
