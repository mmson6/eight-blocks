import type { Tx } from "./tx";

/** Nobody pays it any more. The $3.00 can be used again. The drafts stay until the nightly tidying up, because nobody sees them. */
export async function closeOne(tx: Tx, checkoutId: string, now: Date): Promise<void> {
  const checkout = await tx.checkouts.get(checkoutId);
  if (checkout.status !== "open") return;
  await tx.checkouts.giveBackDiscounts(checkoutId, now);
  await tx.checkouts.setStatus(checkoutId, "expired", now);
}
