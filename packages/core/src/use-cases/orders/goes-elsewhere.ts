import type { OrderRecord, Tx } from "../tx";

/**
 * They stood at the counter or at a closed door, and have chosen something else on their phone: another day, the mail, another coffee, or their
 * money. So nobody opens the door for them anymore, and nobody looks for their bag.
 */
export async function goesElsewhere(tx: Tx, order: OrderRecord, now: Date): Promise<void> {
  const a = await tx.arrivals.openWith(order.id);
  if (!a) return;
  // At the counter they may still wait for another bag. From a closed door they go home with all of them.
  const others = (await tx.arrivals.bagsOf(order)).filter(
    (b) => b.id !== order.id && a.orderIds.includes(b.id),
  );
  if (a.kind !== "door" && others.length > 0) return;
  await tx.arrivals.end(a.id, "over", now);
  await tx.outbox.add({ kind: "note_over", about: { shopId: a.shopId, key: `here:${a.id}`, by: "" } });
}
