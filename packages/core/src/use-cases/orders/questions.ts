import type { ChoiceKind, ChoiceOption } from "../../orders/choices";
import { TWICE_AFTER_DAYS } from "../../shared/limits";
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

/** "I wait", some days ago. Nobody asks them the same again so soon. A question that the shop has answered with a new hour was no yes to wait. */
export const hasJustSaidWait = (before: { readonly waitsSince: Date | null }, now: Date): boolean =>
  before.waitsSince !== null && now.getTime() - before.waitsSince.getTime() < TWICE_AFTER_DAYS * 86_400_000;
