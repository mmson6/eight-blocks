import { localTime } from "../../shared/local-time";
import type { Tx } from "../tx";

/**
 * A bag can turn out to be from a stopped roast after everybody was told: "All roasted" came from a tablet that had no signal, or somebody pressed it only
 * then. It stays in the shop (`heldBack`). So its customer hears the same as everybody else, and chooses. Returns how many there were.
 */
export async function joinStops(tx: Tx, now: Date): Promise<number> {
  const late = await tx.stops.notCounted();
  for (const { stopId, orderId, bags, open } of late) {
    const stop = await tx.stops.get(stopId);
    await tx.stops.addOrder(stopId, orderId, bags);
    await tx.orders.note(orderId, "batch_stopped", now, { kind: "system" }, stop.kind);
    if (open === 0) await tx.stops.choose(stopId, orderId, "settled", "time", now);
    // Nobody has been told yet. Then this one hears it together with the others.
    if (!stop.toldAt || !stop.chooseBy) continue;
    // Too late to choose: the money goes back by itself, and that letter says why.
    const { shop } = await tx.orders.get({ id: orderId });
    if (localTime(now, shop.timeZone).day > stop.chooseBy) continue;
    await tx.outbox.add({
      kind: "email",
      email: stop.kind === "safety" ? "do_not_drink" : "batch_not_right",
      about: { orderId, stopId },
    });
  }
  return late.length;
}
