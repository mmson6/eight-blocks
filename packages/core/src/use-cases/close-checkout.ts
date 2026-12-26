import type { CheckoutRecord, Tx } from "./tx";

/**
 * Nobody pays it any more. The $3.00 can be used again. The drafts stay until the nightly tidying up, because nobody sees them, and because
 * money that comes after all still finds what it was for. Null: it was paid or over already.
 */
export async function closeOne(tx: Tx, checkoutId: string, now: Date): Promise<CheckoutRecord | null> {
  const checkout = await tx.checkouts.get(checkoutId);
  if (checkout.status !== "open") return null;
  await tx.checkouts.giveBackDiscounts(checkoutId, now);
  await tx.checkouts.setStatus(checkoutId, "expired", now);
  return checkout;
}
