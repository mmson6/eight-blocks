import type { Cents } from "../shared/money";
import { addDays, type PlainDate } from "../shared/plain-date";

// A new bag for one that went wrong is an order of its own that costs nothing (docs/FLOWS.md, "A new
// bag"). So the roast plan, the pack list, the label and the reminders need no rule of their own.

/** A roast of the same coffee that is still ahead. */
export interface RoastAhead {
  readonly id: string;
  readonly roastOn: PlainDate;
  readonly orderBy: Date;
}

/** If the coffee is not roasted this soon, we offer only the money. */
export const NEW_BAG_WITHIN_DAYS = 14;

/**
 * The roast that makes the new bag: the first one that still takes orders. A full roast takes it too,
 * because the bag limit is for new customers. Null: offer the money back instead.
 */
export function roastForNewBag(
  roasts: readonly RoastAhead[],
  today: PlainDate,
  now: Date,
): RoastAhead | null {
  const last = addDays(today, NEW_BAG_WITHIN_DAYS);
  const open = roasts.filter((roast) => now < roast.orderBy && roast.roastOn <= last);
  return [...open].sort((a, b) => (a.roastOn < b.roastOn ? -1 : 1))[0] ?? null;
}

export interface NewBagMoney {
  /** What the roastery gets with its next payout (`order_transfer.amount_cents`). */
  readonly shopGets: Cents;
  readonly because: "its_price" | "commission_back";
  readonly labelPaidBy: "roastery" | "platform";
}

/**
 * The customer pays nothing. If the mistake was the roastery's, it carries the second bag and the label,
 * and our commission on the first bag goes back to it. If not, we buy the second bag from it: at its
 * full price, without commission or card fee, and with a label from us.
 */
export function newBagMoney(
  pays: "roastery" | "platform",
  bags: { readonly price: Cents; readonly commission: Cents },
): NewBagMoney {
  return pays === "roastery"
    ? { shopGets: bags.commission, because: "commission_back", labelPaidBy: "roastery" }
    : { shopGets: bags.price, because: "its_price", labelPaidBy: "platform" };
}

/**
 * The next number in one payment. EB-1042-A and EB-1042-B are followed by EB-1042-C. A payment with one
 * order has no letter, so its new bag is EB-1041-B.
 */
export function nextOrderNumber(inThisPayment: readonly string[]): string {
  const first = inThisPayment[0];
  if (first === undefined) throw new RangeError("A new bag needs the order it belongs to");
  if (inThisPayment.length >= 26) throw new RangeError("One payment cannot hold more than 26 orders");
  const letter = String.fromCharCode("A".charCodeAt(0) + inThisPayment.length);
  return `${first.replace(/-[A-Z]$/, "")}-${letter}`;
}
