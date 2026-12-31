import { localTime } from "../../shared/local-time";
import type { Tx } from "../tx";

/**
 * The shop has another address. Whoever has a bag there, or gets one from a roast to come, hears it before they stand at the old door
 * (roasters, rule 46). Also if the shop has given up its counter: these bags are paid, and wait there.
 */
export async function tellTheyMoved(tx: Tx, shopId: string, now: Date): Promise<void> {
  const [shop] = await tx.shopping.shops([shopId]);
  if (!shop) return;
  for (const { id } of await tx.otherDays.allBags(shopId, localTime(now, shop.timeZone).day)) {
    await tx.outbox.add({
      kind: "email",
      email: "shop_moved",
      about: { orderId: id, at: now.toISOString() },
    });
  }
}
