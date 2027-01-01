import type { InvoiceNow } from "@eightblocks/contracts";

/** The dot beside an invoice: late, still to come, or done. */
export const billTone = ({ is }: InvoiceNow): "bad" | "good" | null =>
  is === "paid" || is === "nothing_left" ? null : is === "late" ? "bad" : "good";
