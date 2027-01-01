/** Where a payout is. One column says it (`payout.status`). */
export type PayoutNow =
  | { readonly is: "planned" }
  | { readonly is: "sent" }
  | { readonly is: "paid" }
  /** The bank of the shop sent it back. `bankSays`: why, if it has said so. */
  | { readonly is: "failed"; readonly bankSays: string | null };

/** It leaves us or has left, and nobody has said yet that it is there. */
export const isPayoutMoving = (p: PayoutNow): boolean => p.is === "planned" || p.is === "sent";
