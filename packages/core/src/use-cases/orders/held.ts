import type { PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import type { OrderItem, OrderRecord, Tx } from "../tx";
import { coffeesIn } from "./in-a-set";

// A bag of a stopped roast stays in the shop: nobody hands it over, mails it, or tells somebody that it is ready.

/** Every bag of it is one of those (`tx.stops.heldBack`). If only one of two coffees was stopped, the other one may go. */
export const isAllHeld = (items: readonly { readonly id: string }[], held: readonly string[]): boolean =>
  items.length > 0 && items.every((i) => held.includes(i.id));

export const staysInTheShop = async (tx: Tx, order: Pick<OrderRecord, "id" | "items">): Promise<boolean> =>
  isAllHeld(order.items, await tx.stops.heldBack(order.id));

export async function mayLeaveTheShop(tx: Tx, order: Pick<OrderRecord, "id" | "items">): Promise<void> {
  if (await staysInTheShop(tx, order)) throw new Refused("too_late", { why: "batch_stopped" });
}

/**
 * They picked up the other coffee of this order while this roast was stopped, so its bag stayed (`STAYED_IN_THE_SHOP` asks the database the same). Only
 * for pickup: nobody has told us what was in a box.
 */
export const stayedThere = (
  o: { readonly get: "pickup" | "shipping"; readonly gotItAt: Date | null },
  stop: { readonly stoppedAt: Date; readonly reopenedAt: Date | null },
): boolean =>
  o.get === "pickup" &&
  o.gotItAt !== null &&
  stop.stoppedAt < o.gotItAt &&
  (stop.reopenedAt === null || stop.reopenedAt > o.gotItAt);

/** The bags of this order that are from the stopped roast. */
export const stoppedItems = (
  order: Pick<OrderRecord, "items">,
  stop: { readonly productId: string; readonly roastedOn: PlainDate },
): OrderItem[] =>
  order.items.filter((i) => coffeesIn(i).includes(stop.productId) && i.roastedOn === stop.roastedOn);

/**
 * What stands on their receipt: the stopped coffee, or the set that it is in. Nobody looks for a coffee that they never chose, and a warning that
 * nobody understands helps nobody. `name` is that of the coffee.
 */
export function boughtAs(
  order: Pick<OrderRecord, "items">,
  stop: { readonly productId: string; readonly roastedOn: PlainDate },
  name: string,
): string {
  const names = stoppedItems(order, stop).map((i) => (i.productId === stop.productId ? name : i.name));
  return [...new Set(names)].join(" and ") || name;
}

/**
 * A bag has left this order: nobody could find it, or its money went back. If it was from a stopped roast, there is nothing left to choose about
 * it. Without this the clock would look for it every morning.
 */
export async function settleStops(tx: Tx, orderId: string, now: Date): Promise<void> {
  const open = await tx.stops.openOf(orderId);
  if (open.length === 0) return;
  const order = await tx.orders.get({ id: orderId });
  for (const stop of open)
    if (stoppedItems(order, stop).length === 0)
      await tx.stops.choose(stop.id, orderId, "settled", "time", now);
}
