import type { PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import type { StopRecord } from "../problems/stops";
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
 * The other coffee of this order left the shop while this roast was stopped, so its bag stayed (`STAYED_IN_THE_SHOP` asks the database the same). Whoever
 * printed the label for a box after the stop had read what does not go in it. With a label from before, the bag may be in there.
 */
export function stayedThere(
  o: {
    readonly get: "pickup" | "shipping";
    readonly gotItAt: Date | null;
    /** When the label of its box was asked for. */
    readonly labelAt: Date | null;
  },
  stop: {
    readonly stoppedAt: Date;
    readonly reopenedAt: Date | null;
    /** A tablet without a signal did not know of it, and gave the bag away (`Stops.gaveAway`). */
    readonly leftAllTheSame: boolean;
  },
): boolean {
  if (stop.leftAllTheSame) return false;
  const at = o.get === "pickup" ? o.gotItAt : o.labelAt;
  return at !== null && stop.stoppedAt < at && (stop.reopenedAt === null || stop.reopenedAt > at);
}

/** The bags of this order that are from the stopped roast, or planned in it (`IS_OF_STOP` in the database). */
export const stoppedItems = (
  order: Pick<OrderRecord, "items">,
  stop: { readonly productId: string; readonly roastedOn: PlainDate },
): OrderItem[] =>
  order.items.filter(
    (i) => coffeesIn(i).includes(stop.productId) && (i.roastedOn ?? i.roastOn) === stop.roastedOn,
  );

/**
 * May this customer read that it is fine again? Not while another coffee in the same bag is still stopped: it is in a set, and what we say about one of
 * them somebody would take for all.
 */
export async function isFineForThem(
  tx: Tx,
  order: Pick<OrderRecord, "id" | "items">,
  stop: Pick<StopRecord, "id" | "productId" | "roastedOn" | "reopenedAt">,
): Promise<boolean> {
  if (stop.reopenedAt === null) return false;
  const running = (await tx.stops.runningOn(order.id)).filter((s) => s.kind === "safety" && s.id !== stop.id);
  return !stoppedItems(order, stop).some((i) =>
    running.some((s) => stoppedItems({ items: [i] }, s).length > 0),
  );
}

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
 * A bag has left this order: nobody could find it, its money went back, or it comes from another roast now. If it was from a stopped roast, there is
 * nothing left to choose about it. Without this the clock would look for it every morning.
 */
export async function settleStops(
  tx: Tx,
  orderId: string,
  now: Date,
  /** Nobody can have handed them a bag of that roast, so whoever was not told yet hears nothing. */
  neverHadIt = false,
): Promise<void> {
  const open = await tx.stops.openOf(orderId);
  if (open.length === 0) return;
  const order = await tx.orders.get({ id: orderId });
  for (const stop of open.filter((s) => stoppedItems(order, s).length === 0))
    if (neverHadIt && !stop.toldAt) await tx.stops.removeOrder(stop.id, orderId);
    else await tx.stops.choose(stop.id, orderId, neverHadIt ? "other_roast" : "settled", "time", now);
}
