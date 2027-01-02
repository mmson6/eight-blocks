import { type Place, taxRateOn } from "../../pricing/tax-rate";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import type { Tx } from "../tx";

/** One of us has looked up what this town takes on coffee. Nobody sells from a town before that, or the shop would owe a tax that nobody paid. */
export const isTaxKnown = async (tx: Tx, place: Place, on: PlainDate): Promise<boolean> =>
  taxRateOn(await tx.shopping.taxRates([place.region]), place, "groceries", on) !== null;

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
