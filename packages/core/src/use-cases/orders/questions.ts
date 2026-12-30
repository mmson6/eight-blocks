import type { ChoiceKind, ChoiceOption } from "../../orders/choices";
import type { Tx } from "../tx";

/** The bags that nobody can make, and about which the customer has not decided yet. */
export const missingIn = (
  open: { readonly kind: ChoiceKind; readonly offers: Readonly<Record<string, string>> } | null,
): readonly string[] =>
  open?.kind === "cannot_make" && open.offers.items ? open.offers.items.split(",") : [];

/**
 * Something else has answered a question: the shop has said a new time, or the bag leaves with the mail. A question about a bag that nobody makes stays
 * open, because the money for it is still with us.
 */
export async function closeOther(
  tx: Tx,
  orderId: string,
  how: ChoiceOption | "outdated",
  now: Date,
): Promise<void> {
  if (missingIn(await tx.choices.openOf(orderId)).length === 0) await tx.choices.close(orderId, how, now);
}
