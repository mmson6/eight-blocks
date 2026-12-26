/** The dot beside an invoice: late, still to come, or done. */
export const billTone = (b: { readonly status: string; readonly late: number }): "bad" | "good" | null =>
  b.status === "paid" ? null : b.late > 0 ? "bad" : "good";
