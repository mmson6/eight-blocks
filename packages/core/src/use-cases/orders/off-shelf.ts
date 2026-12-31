import { KEEP_AFTER_HOLD_DAYS } from "../../orders/transitions";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { freshBags } from "../shop/ready-bags";
import type { OrderItem, OrderRecord, Tx } from "../tx";
import { changed } from "./changed";
import { type Member, orderAt } from "./shop";

// A bag on the shelf that belongs to nobody anymore: the customer took the money or gets another one, or fourteen days are over (roasters, rule 61). It is listed until
// somebody taps it. A fresh one can be sold again, without the old name on it. The same for a ready bag that was set aside for an order which its
// customer cancels before the rest of it is roasted: it does not stand with the ready bags anymore, so nobody can buy it until somebody has put it back.

export type NobodysBecause = "money_back" | "new_bag" | "nobody_came";
/** Which bags of an order are nobody's, and why. null: somebody may still come for them, or none of them ever stood there. */
export function nobodysBags(
  order: Pick<
    OrderRecord,
    | "fulfillment"
    | "status"
    | "statusSince"
    | "readyAt"
    | "neverLeft"
    | "newBagIsOff"
    | "cameBack"
    | "isTest"
    | "items"
  >,
  /** The lines of which a bag was set aside before all of the order was there (`toKeep`). */
  setAside: readonly string[],
  now: Date,
): { readonly because: NobodysBecause; readonly items: readonly OrderItem[] } | null {
  if (order.isTest) return null;
  const isPickup = order.fulfillment === "pickup";
  const moneyIsBack = order.status === "cancelled" || order.status === "refunded";
  const instead = order.newBagIsOff ? "money_back" : "new_bag";
  // The mail brought a box back to the shop, and its customer has their money or another bag by now.
  if (!isPickup && order.cameBack && (moneyIsBack || order.neverLeft))
    return { because: moneyIsBack ? "money_back" : instead, items: order.items };
  if (!order.readyAt) {
    // A box with it may have left before the money went back. Nobody cancels after that.
    const neverLeft = moneyIsBack && (isPickup || order.status === "cancelled");
    const items = neverLeft ? order.items.filter((i) => setAside.includes(i.id)) : [];
    return items.length > 0 ? { because: "money_back", items } : null;
  }
  if (!isPickup) return null;
  if (moneyIsBack) return { because: "money_back", items: order.items };
  if (order.neverLeft) return { because: instead, items: order.items.filter((i) => i.replaced > 0) };
  const days = (now.getTime() - order.statusSince.getTime()) / 86_400_000;
  return order.status === "expired" && days > KEEP_AFTER_HOLD_DAYS
    ? { because: "nobody_came", items: order.items }
    : null;
}

/** Whole beans that are still fresh enough to be sold as a ready bag. Ground ones are not: nobody knows for whom. */
export const canSellAgain = (
  items: readonly OrderItem[],
  shop: Pick<OrderRecord["shop"], "market">,
  today: PlainDate,
): readonly OrderItem[] =>
  items.filter(
    (i) =>
      i.grind === "whole_bean" &&
      i.roastedOn !== null &&
      addDays(i.roastedOn, shop.market.readySaleDays) >= today,
  );

export const makeTakeOffShelf =
  ({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) =>
  (m: Member, number: string, sellAgain: boolean): Promise<{ readonly bags: number }> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const order = await orderAt(tx, m, number);
      const there = nobodysBags(order, await tx.orders.setAsideOf(order.id), now);
      if (!there) throw new Refused("changed_meanwhile");
      // Somebody else has taken it off a moment ago.
      if (!(await tx.orders.offShelf(order.id, m.userId, now)) || !sellAgain) return { bags: 0 };
      const { day: today } = localTime(now, order.shop.timeZone);
      const coffees = await tx.catalog.of(m.shopId);
      const days = order.shop.market.readySaleDays;
      let bags = 0;
      for (const item of canSellAgain(there.items, order.shop, today)) {
        const coffee = coffees.find((c) => c.sizes.some((s) => s.id === item.variantId));
        const size = coffee?.sizes.find((s) => s.id === item.variantId);
        const roastedOn = item.roastedOn as PlainDate;
        if (!coffee || !size?.available || (await tx.stops.isStopped(coffee.id, roastedOn))) continue;
        const ready = freshBags(size.ready, days, today);
        const oldest = ready && ready.roastedOn < roastedOn ? ready.roastedOn : roastedOn;
        const all = (ready?.bags ?? 0) + item.quantity;
        await tx.catalog.setReady(size.id, { bags: all, roastedOn: oldest });
        await changed(tx, m, null, "ready_bags", {
          coffee: coffee.name,
          n: String(all),
          page: `/coffees/${coffee.id}`,
        });
        bags += item.quantity;
      }
      return { bags };
    });
