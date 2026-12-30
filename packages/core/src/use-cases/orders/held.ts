import { Refused } from "../../shared/refused";
import type { OrderRecord, Tx } from "../tx";

// A bag of a stopped roast stays in the shop: nobody hands it over, mails it, or tells somebody that it is ready.

/** Every bag of it is one of those (`tx.stops.heldBack`). If only one of two coffees was stopped, the other one may go. */
export const isAllHeld = (items: readonly { readonly id: string }[], held: readonly string[]): boolean =>
  items.length > 0 && items.every((i) => held.includes(i.id));

export const staysInTheShop = async (tx: Tx, order: Pick<OrderRecord, "id" | "items">): Promise<boolean> =>
  isAllHeld(order.items, await tx.stops.heldBack(order.id));

export async function mayLeaveTheShop(tx: Tx, order: Pick<OrderRecord, "id" | "items">): Promise<void> {
  if (await staysInTheShop(tx, order)) throw new Refused("too_late", { why: "batch_stopped" });
}
