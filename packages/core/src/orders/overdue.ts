import type { OrderStatus } from "./transitions";

// Nothing on a page may be untrue because somebody forgot to press a button. A clock job asks this
// for every open order, and the order page asks it each time it opens.

export interface OrderPlan {
  readonly status: OrderStatus;
  /** Six in the evening of its roast day. null: the bag was roasted before it was sold. */
  readonly askIfRoastedAt: Date | null;
  /** When it should stand on the shelf, or have left with the carrier. */
  readonly promisedAt: Date;
  /** The shop has named a new time before. If it does not keep that one either, the customer chooses at once. */
  readonly isSecondPromise?: boolean;
}

/**
 * `ask_shop`: "Did you roast today?" (Web 5.79). The customer hears nothing yet. From the next morning on the page says that it is not ready.
 * `late`: the shop is asked again, and the order page says "It is not ready yet" (Web 3.43).
 * `customer_chooses`: wait, or all the money back. The shop had its time to answer.
 */
export type Overdue = "on_time" | "ask_shop" | "late" | "customer_chooses";

/** `answerHours` is the setting `market.shop_answer_hours`. */
export function overdue(order: OrderPlan, answerHours: number, now: Date): Overdue {
  const waitsForRoast = order.status === "placed" || order.status === "scheduled";
  if (!waitsForRoast && order.status !== "roasted") return "on_time";
  const patience = order.isSecondPromise ? 0 : answerHours * 3_600_000;
  if (now.getTime() >= order.promisedAt.getTime() + patience) return "customer_chooses";
  if (now >= order.promisedAt) return "late";
  if (waitsForRoast && order.askIfRoastedAt !== null && now >= order.askIfRoastedAt) return "ask_shop";
  return "on_time";
}
