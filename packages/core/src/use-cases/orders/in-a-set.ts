import type { OrderItem } from "../tx";

/** The coffees in one line of an order: the coffee itself, or the ones of a set. */
export const coffeesIn = (item: Pick<OrderItem, "productId" | "madeOf">): readonly string[] =>
  item.madeOf.length > 0 ? item.madeOf.map((c) => c.productId) : [item.productId];
