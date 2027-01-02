import { whenSilent } from "../../orders/choices";
import { localTime } from "../../shared/local-time";
import { addDays } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import type { OrderRecord, Tx } from "../tx";
import { settleStops } from "./held";
import { may } from "./may";
import { eveningOf, offersFor } from "./moving";
import { isAwaited } from "./one-trip";
import { missingIn } from "./questions";

/**
 * Nobody can make these bags (Web 7.9). The customer picks: the next roast, a similar coffee, or the money. Until then the bags are in no roast, so
 * nobody weighs green coffee for them, and "Everything is roasted" is not said about them.
 */
export async function askWhatInstead(
  tx: Tx,
  order: OrderRecord,
  itemIds: readonly string[] | null,
  shopSays: string,
  now: Date,
  /** It was made, and is not there anymore: torn, given to somebody else, or nobody can find it. So it did not miss its roast. */
  isGone = false,
): Promise<void> {
  may(order, "cannot_make", "roastery", now);
  // What a roast has made already is there. With nothing still to be made it is about a bag that was sold from the shelf, and is gone.
  const awaited = order.items.filter(isAwaited);
  const some = awaited.length > 0 ? awaited : order.items.filter((i) => i.roastId === null);
  const wanted = itemIds ?? some.map((i) => i.id);
  if (wanted.length === 0 || wanted.some((id) => !order.items.some((i) => i.id === id))) {
    throw new Refused("invalid_request", { field: "itemIds" });
  }
  // The Rwanda yesterday, and now the Guji, too: one answer for both. Two people of the shop who press the same send one letter.
  const missing = missingIn(await tx.choices.openOf(order.id));
  if (wanted.every((id) => missing.includes(id))) return;
  const items = [...new Set([...missing, ...wanted])];
  const from = order.items.find((i) => items.includes(i.id) && i.roastId !== null)?.roastId ?? order.roastId;
  const { options, offers } = await offersFor(tx, order, items, now, from);
  for (const id of items)
    await tx.orders.changeItem(id, { roastId: null, roastedOn: null, saidRoastedAt: null });
  await settleStops(tx, order.id, now, !isGone);
  const tomorrow = addDays(localTime(now, order.shop.timeZone).day, 1);
  await tx.choices.close(order.id, "outdated", now);
  await tx.choices.open(order, {
    kind: "cannot_make",
    options,
    withoutAnswer: whenSilent("cannot_make"),
    answerBy: eveningOf(tomorrow, order.shop.timeZone),
    shopSays,
    offers: isGone ? { ...offers, gone: "yes" } : offers,
    at: now,
  });
  await tx.orders.note(order.id, "shop_answered", now, { kind: "system" }, "cannot_make");
  await tx.outbox.add({
    kind: "email",
    email: "cannot_make",
    about: { orderId: order.id, at: now.toISOString() },
  });
}
