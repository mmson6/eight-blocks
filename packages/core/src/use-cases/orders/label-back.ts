import { reversed } from "../../books/entries";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { oneByOne } from "../one-by-one";
import type { By, OrderRecord, Tx } from "../tx";

/** For every line in the books about one label. */
export const aboutLabel = (order: OrderRecord, boxId: string, at: Date) => ({
  roasteryId: order.shop.id,
  orderId: order.id,
  checkoutId: order.checkoutId,
  ref: boxId,
  at,
});

/**
 * The box does not go, or it goes somewhere else. A label that nobody has used gives its price back to whoever paid it, to the cent, so the
 * next one is paid by the same. False: there is none, or the mail has the box.
 */
export async function giveLabelBack(tx: Tx, order: OrderRecord, by: By, now: Date): Promise<boolean> {
  const open = await tx.boxes.openOf(order.id);
  if (!open || (open.status !== "label" && open.status !== "buying")) return false;
  if (!(await tx.boxes.cancelled(open.id))) return false;
  await tx.orders.note(order.id, "label_cancelled", now, by);
  // While it is being bought, the worker finds the row cancelled and gives it back itself.
  if (open.status === "buying" || !open.labelRef) return true;
  for (const written of await tx.books.entries({ ref: open.id, kinds: ["label"] }))
    await tx.books.write(reversed(written, "label_cancelled"), aboutLabel(order, open.id, now));
  await tx.outbox.add({ kind: "label_back", about: { ref: open.labelRef } });
  return true;
}

/**
 * The order is over, or it goes another way, and nothing of it is roasted yet. So nothing is in the box. Later the box may lie in a mailbox
 * without a scan, and then only the shop knows.
 */
export async function noBoxGoes(tx: Tx, order: OrderRecord, by: By, now: Date): Promise<void> {
  if (order.fulfillment === "shipping" && (order.status === "placed" || order.status === "scheduled"))
    await giveLabelBack(tx, order, by, now);
}

/**
 * USPS gives money back for a label until 30 days after it was printed (https://docs.easypost.com/docs/shipments/shipping-refund). After
 * three weeks without a scan no box lies in a mailbox any more.
 */
const NEVER_USED_DAYS = 21;

/** Labels that nobody has used, of orders that are over: the shop forgot to press "Cancel this label". */
export const makeGiveBackOldLabels =
  ({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) =>
  async (): Promise<number> => {
    const now = clock.now();
    const before = new Date(now.getTime() - NEVER_USED_DAYS * 86_400_000);
    const by = { kind: "system" } as const;
    const old = await unit.run(by, (tx) => tx.boxes.neverUsed(before));
    return oneByOne(old, (id) =>
      unit.run(by, async (tx) => ((await giveLabelBack(tx, await tx.orders.get({ id }), by, now)) ? 1 : 0)),
    );
  };
