import type { PlainDate } from "../../shared/plain-date";
import type { OrderItem, OrderRecord } from "../tx";

// "One trip" (Web 2.8): one order with bags from two roasts, or one from the shelf and one that is still roasted. Its day is that of the later one.
// What happens to one roast says nothing about the bag of the other one.

type Bag = Pick<OrderItem, "roastedOn">;

/** No roast has made it yet. */
export const isAwaited = (i: Bag): boolean => i.roastedOn === null;

/** Nobody can make this bag, or find it. The customer has not said yet what they want instead (`askWhatInstead`). */
export const isAsked = (i: Bag & Pick<OrderItem, "roastId">): boolean => i.roastId === null && isAwaited(i);

/** It was one of the ready bags when somebody bought it. */
export const isFromShelf = (i: Bag & Pick<OrderItem, "roastId">): boolean =>
  i.roastId === null && i.roastedOn !== null;
/**
 * Bags from the shelf that somebody has to take away from those that anybody can buy, although nobody hears of it: the order still waits for a roast,
 * or it goes in a box. A pickup with nothing else in it is set aside for good (`mark_ready`), and is none of them.
 */
export const toKeep = (
  order: Pick<OrderRecord, "status" | "fulfillment" | "roastId" | "items">,
): readonly OrderItem[] =>
  (order.status === "placed" || order.status === "scheduled") &&
  (order.fulfillment === "shipping" || order.roastId !== null)
    ? order.items.filter(isFromShelf)
    : [];

/** All that is left of an order. */
export const isMissing = (items: readonly (Bag & Pick<OrderItem, "roastId">)[]): boolean =>
  items.length > 0 && items.every(isAsked);

/** The bags of an order that this roast still has to make. */
export const madeIn = (order: Pick<OrderRecord, "items">, roastId: string): readonly OrderItem[] =>
  order.items.filter((i) => i.roastId === roastId && isAwaited(i));

/** The day of the first roast that nobody has confirmed yet. That is the one about which we ask the shop "Did you roast?". */
export const awaitedOn = (order: {
  readonly roastOn: PlainDate | null;
  readonly items: readonly (Bag & Pick<OrderItem, "roastOn">)[];
}): PlainDate | null =>
  order.items
    .filter(isAwaited)
    .flatMap((i) => i.roastOn ?? [])
    .sort()[0] ?? order.roastOn;

/** The day that stands on a bag: that of its roast, also before it. An order with bags from two roasts has only the later one of them. */
export const dayOfBag = (
  bag: Pick<OrderItem, "roastedOn" | "roastOn">,
  order: { readonly roastOn: PlainDate | null },
): PlainDate | null => bag.roastedOn ?? bag.roastOn ?? order.roastOn;

/** The day that stands on an order: that of its last bag. null: it still waits for one. */
export const roastedOnOf = (items: readonly Bag[]): PlainDate | null =>
  items.some(isAwaited)
    ? null
    : (items
        .flatMap((i) => i.roastedOn ?? [])
        .sort()
        .at(-1) ?? null);

interface RoastOfTrip {
  readonly id: string;
  readonly roastOn: PlainDate;
  readonly orderBy: Date;
}
/**
 * The last roast that still has to make a bag decides the day, and changes end with the first one that closes (`tripsOf`). null: nothing of it is
 * roasted anymore.
 */
export function dayOfTrip<R extends RoastOfTrip>(
  bags: readonly { readonly roast: R; readonly isAwaited: boolean }[],
): { readonly last: R; readonly changeUntil: Date } | null {
  const last = bags
    .filter((b) => b.isAwaited)
    .map((b) => b.roast)
    .sort((a, b) => a.roastOn.localeCompare(b.roastOn))
    .at(-1);
  if (!last) return null;
  const changeUntil = new Date(Math.min(...bags.map((b) => b.roast.orderBy.getTime())));
  return { last, changeUntil };
}
