import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { pricesFor } from "../buy";
import type { MenuShop } from "../menu";
import { priceBag } from "../price-bag";
import type { Tx } from "../tx";

/** So many roasts to pick from. A birthday is rarely further away, and the coffee may be another one by then. */
export const GIFT_ROASTS = 3;

export interface GiftDay {
  readonly on: PlainDate;
  /** Orders for this roast close. */
  readonly orderBy: Date;
  readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
}

/** "Roast it on" (Web 12.9): the next roasts that still have room for so many bags. None, if the shop does not ship. */
export const makeGiftDays =
  ({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) =>
  (o: {
    readonly variantId: string;
    readonly quantity: number;
  }): Promise<{ readonly shop: MenuShop; readonly days: readonly GiftDay[] }> =>
    unit.look(SYSTEM, async (tx) => {
      const line = { ...o, grind: "whole_bean", from: "roast" as const, saw: null };
      const nobody = { person: { userId: null, email: null }, cameFrom: {} };
      const prices = await pricesFor(tx, clock.now(), { lines: [line] }, nobody);
      const shop = prices.menu[0]?.shop;
      if (!shop) throw new NotFound("coffee");
      const days: GiftDay[] = [];
      let notBefore: PlainDate | null = null;
      while (days.length < GIFT_ROASTS) {
        const bag = priceBag(
          [{ ...line, ...(notBefore ? { notBefore } : {}) }],
          [{ roasteryId: shop.id, get: "shipping", trips: "one" }],
          prices,
        );
        const [order] = bag.orders;
        const isBox = order?.get === "shipping" && bag.lines[0]?.problem === null;
        if (!isBox || !order.roastOn || !order.trip.changeUntil) break;
        days.push({ on: order.roastOn, orderBy: order.trip.changeUntil, arrives: order.arrives });
        notBefore = addDays(order.roastOn, 1);
      }
      return { shop, days };
    });
