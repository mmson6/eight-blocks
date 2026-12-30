import { holdUntil } from "../../orders/hold";
import { localTime } from "../../shared/local-time";
import { Refused } from "../../shared/refused";
import { openDaysOf } from "../menu";
import { settleStops } from "../problems/stops";
import type { OrderRecord, Tx } from "../tx";
import { nobodyWaitsFor } from "./arrivals";
import { askWhatInstead } from "./asking";
import { changed } from "./changed";
import { may } from "./may";
import { toKeep } from "./one-trip";
import { type Member, orderAt, type ShopDeps, type TapTime, tappedAt } from "./shop";

// What happened to a bag at the counter (roasters 3.20 to 3.25): another one given, none left, or it lay on the table when they were gone.

export type AtCounter =
  /** It was torn, or not the right one. They have another one now. */
  | {
      readonly what: "another_bag";
      readonly itemId: string | null;
      readonly because: BagWrong;
      readonly fromReady: boolean;
    }
  /** There is no other bag. The customer chooses: the next roast, another coffee, or the money. */
  | { readonly what: "none_left"; readonly itemId: string | null; readonly because: BagWrong | "not_found" }
  /** They have forgotten it, or it was somebody else after all. It stands on the shelf again. */
  | { readonly what: "still_here"; readonly because: "forgot" | "somebody_else" };
export type BagWrong = "torn" | "wrong_grind" | "wrong_coffee" | "wants_another";

const NONE_LEFT = "There is no other bag of it in the shop.";
const NOT_FOUND = "We could not find your bag, and there is no other one.";

export const makeAtCounter =
  ({ unit, clock }: ShopDeps) =>
  (m: Member, number: string, o: AtCounter, when: TapTime = {}): Promise<void> =>
    unit.run({ kind: "user", userId: m.userId }, async (tx) => {
      const now = clock.now();
      const at = tappedAt(now, when);
      const by = { kind: "roastery_member", userId: m.userId } as const;
      const order = await orderAt(tx, m, number);
      switch (o.what) {
        case "another_bag": {
          const item = itemOf(order, o.itemId);
          if (o.fromReady) await tx.orders.takeReadyBag(item.variantId, 1);
          await tx.orders.note(order.id, "counter", at, by, `another_bag:${o.because}`);
          await changed(tx, m, order, "another_bag", { because: o.because, coffee: item.name });
          return;
        }
        case "none_left": {
          const item = itemOf(order, o.itemId);
          // One of the ready bags, in an order that still waits for a roast: it waits on, and only this bag is asked about.
          if (toKeep(order).includes(item)) {
            await tx.catalog.setReady(item.variantId, null);
            await tx.orders.note(order.id, "counter", at, by, `none_left:${o.because}`);
            await askWhatInstead(
              tx,
              order,
              [item.id],
              o.because === "not_found" ? NOT_FOUND : NONE_LEFT,
              now,
            );
            await changed(tx, m, order, "none_left", { because: o.because, coffee: item.name });
            return;
          }
          // They hold it in their hands already: then it is a matter of the page for problems.
          if (order.status === "fulfilled") {
            await backOnShelf(tx, order, at, by, "none_left");
            await tx.orders.takeBackRelease(order.id);
          }
          const there = order.status === "fulfilled" ? await orderAt(tx, m, number) : order;
          if (there.status === "expired") await tx.orders.takeBackRelease(order.id);
          // It was sold from the ready bags, and there is none: nobody else should buy one that is not there.
          if (there.status === "placed") await tx.catalog.setReady(item.variantId, null);
          await tx.orders.changeItem(item.id, { roastedOn: null, saidRoastedAt: null });
          await tx.orders.step(there, {
            to: may(there, "none_left", "roastery", now),
            event: "counter",
            at,
            by,
            note: `none_left:${o.because}`,
            change: { readyAt: null, holdUntil: null },
          });
          await nobodyWaitsFor(tx, there, now, m.userId);
          const without = await orderAt(tx, m, number);
          await settleStops(tx, without, now);
          await askWhatInstead(
            tx,
            without,
            [item.id],
            o.because === "not_found" ? NOT_FOUND : NONE_LEFT,
            now,
          );
          await changed(tx, m, order, "none_left", { because: o.because, coffee: item.name });
          return;
        }
        case "still_here": {
          if (order.status === "ready") return;
          await backOnShelf(tx, order, at, by, o.because);
          await tx.orders.takeBackRelease(order.id);
          await tx.outbox.add({
            kind: "email",
            email: "ready",
            about: {
              orderId: order.id,
              again: o.because === "forgot" ? "forgot" : "somebody_else",
              at: at.toISOString(),
            },
          });
          return;
        }
      }
    });

function itemOf(order: OrderRecord, id: string | null) {
  const item =
    id === null && order.items.length === 1 ? order.items[0] : order.items.find((i) => i.id === id);
  if (!item) throw new Refused("invalid_request", { field: "itemId" });
  return item;
}

async function backOnShelf(
  tx: Tx,
  order: OrderRecord,
  at: Date,
  by: { readonly kind: "roastery_member"; readonly userId: string },
  note: string,
): Promise<void> {
  const today = localTime(at, order.shop.timeZone).day;
  await tx.orders.step(order, {
    to: may(order, "left_here", "roastery", at),
    event: "undone",
    at,
    by,
    note,
    change: {
      fulfilledAt: null,
      // They get their days again.
      holdUntil: holdUntil(today, order.shop.market.holdDays, openDaysOf(order.shop)),
    },
  });
}
