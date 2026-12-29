import { KEEP_AFTER_HOLD_DAYS } from "../../orders/transitions";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import type { OrderRecord, Tx } from "../tx";
import { changed } from "./changed";
import { type Member, orderAt } from "./shop";

// A bag on the shelf that belongs to nobody any more: the customer took the money, or fourteen days are over (roasters, rule 61). It is listed until
// somebody taps it. A fresh one can be sold again, without the old name on it.

/** Why it is nobody's. null: somebody may still come for it, or it never stood there. */
export function nobodysBag(
  order: Pick<OrderRecord, "fulfillment" | "status" | "statusSince" | "readyAt" | "isTest">,
  now: Date,
): "money_back" | "nobody_came" | null {
  if (order.isTest || order.fulfillment !== "pickup" || !order.readyAt) return null;
  if (order.status === "cancelled" || order.status === "refunded") return "money_back";
  const days = (now.getTime() - order.statusSince.getTime()) / 86_400_000;
  return order.status === "expired" && days > KEEP_AFTER_HOLD_DAYS ? "nobody_came" : null;
}

/** Whole beans that are still fresh enough to be sold as a ready bag. Ground ones are not: nobody knows for whom. */
export const canSellAgain = (
  order: Pick<OrderRecord, "items" | "shop">,
  today: PlainDate,
): readonly OrderRecord["items"][number][] =>
  order.items.filter(
    (i) =>
      i.grind === "whole_bean" &&
      i.roastedOn !== null &&
      addDays(i.roastedOn, order.shop.market.readySaleDays) >= today,
  );

export const makeTakeOffShelf =
  ({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) =>
  (m: Member, number: string, sellAgain: boolean): Promise<{ readonly bags: number }> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const order = await orderAt(tx, m, number);
      if (!nobodysBag(order, now)) throw new Refused("changed_meanwhile");
      // Somebody else has taken it off a moment ago.
      if (!(await tx.orders.offShelf(order.id, m.userId, now)) || !sellAgain) return { bags: 0 };
      const { day: today } = localTime(now, order.shop.timeZone);
      const coffees = await tx.catalog.of(m.shopId);
      let bags = 0;
      for (const item of canSellAgain(order, today)) {
        const coffee = coffees.find((c) => c.sizes.some((s) => s.id === item.variantId));
        const size = coffee?.sizes.find((s) => s.id === item.variantId);
        const roastedOn = item.roastedOn as PlainDate;
        if (!coffee || !size?.available || (await tx.stops.isStopped(coffee.id, roastedOn))) continue;
        const there = size.ready && size.ready.bags > 0 ? size.ready : null;
        const oldest = there && there.roastedOn < roastedOn ? there.roastedOn : roastedOn;
        const all = (there?.bags ?? 0) + item.quantity;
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
