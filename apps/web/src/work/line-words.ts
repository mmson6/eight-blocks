import type { BoxToShip, WorkLine } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

const GONE: readonly WorkLine["status"][] = ["shipped", "fulfilled", "cancelled", "refunded"];
/** Where an order stands, from the side of the shop: a word and how loud it is. */
export function standOf(
  o: Pick<
    WorkLine,
    | "status"
    | "get"
    | "roastOn"
    | "label"
    | "cameBack"
    | "asks"
    | "stays"
    | "isNewBag"
    | "isTest"
    | "gift"
    | "neverLeft"
    | "moneyInstead"
    | "box"
    | "arrives"
  >,
  today: string,
): { readonly words: string; readonly tone?: "look" | "good" | "bad" } {
  if (o.neverLeft) return { words: w.WHY_NOBODYS[o.moneyInstead ? "money_back" : "new_bag"] };
  // A bag that is gone stands here, too. Its customer knows about the stop.
  if (o.stays && !GONE.includes(o.status))
    return { words: o.get === "pickup" ? "Do not hand it over" : "Do not send it", tone: "bad" };
  if (o.cameBack) return { words: "The box came back", tone: "look" };
  if (o.asks) return { words: "Waits for their answer", tone: "look" };
  if (o.gift === "waits" && o.status === "placed")
    return { words: "A gift without an address", tone: "look" };
  switch (o.status) {
    case "placed":
    case "scheduled":
      if (o.roastOn === null) return { words: o.get === "pickup" ? "Set it aside" : "To ship", tone: "look" };
      if (o.roastOn < today) return { words: "Not roasted yet", tone: "bad" };
      return o.roastOn === today
        ? { words: "Roasting today", tone: "look" }
        : { words: `In ${w.day(o.roastOn, today)} roast`, tone: "good" };
    case "roasted":
      return o.get === "pickup"
        ? { words: "Set it aside", tone: "look" }
        : { words: o.label ? "Label printed" : "Ready to ship" };
    case "ready":
      return { words: "Waiting for pickup" };
    case "shipped":
      if (w.comesBack(o)) return { words: "On its way back to you", tone: "look" };
      return w.lateBox({ ...o, today })
        ? { words: "Late in the mail", tone: "look" }
        : { words: "On its way" };
    case "fulfilled":
      return { words: o.get === "pickup" ? "Picked up" : "Delivered" };
    case "expired":
      return { words: "Nobody came" };
    case "cancelled":
      return { words: "Cancelled" };
    case "refunded":
      return { words: "Money went back" };
    default:
      return { words: "" };
  }
}

/** "$5.50, paid from what customers were charged". Labels for free shipping are paid by the shop, and those for a new bag by whoever owes it. */
export function whoPaidFor(boxes: readonly Pick<BoxToShip, "paidBy" | "cents" | "isTest">[]): string {
  const sum = (who: BoxToShip["paidBy"]) =>
    boxes.reduce((n, b) => n + (b.paidBy === who && !b.isTest ? b.cents : 0), 0);
  const [theirs, yours] = [sum("customer"), sum("roastery")];
  if (theirs > 0)
    return `${w.usd(theirs)}, paid from what customers were charged${yours > 0 ? `, and ${w.usd(yours)}, yours` : ""}`;
  if (yours > 0) return `${w.usd(yours)}, yours`;
  return boxes.every((b) => b.isTest) ? "Free, because it is only a test" : "We pay for them";
}

/** "Ethiopia Guji Hambela, 12 oz · for Tue, Apr 20 · pickup" becomes a sentence with commas. */
export const whatFor = (o: WorkLine, today: string): string =>
  [
    o.coffees,
    o.roastOn ? `for ${w.day(o.roastOn, today)}` : null,
    o.get === "pickup" ? "pickup" : `ship to ${o.town ?? "them"}`,
  ]
    .filter(Boolean)
    .join(", ");

/** "2 bags, roasted Tue, Apr 13, waiting 1 day" */
export function onTheShelf(o: WorkLine, today: string, timeZone: string): string {
  const waited = o.readyAt ? w.daysBetween(w.dayAt(o.readyAt, timeZone), today) : 0;
  return [
    w.count(o.bags, "bag"),
    o.roastedOn ? `roasted ${w.day(o.roastedOn, today)}` : null,
    o.get === "shipping" && o.town ? `to ${o.town}` : null,
    o.get === "pickup" && waited > 0 ? `waiting ${w.count(waited, "day")}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Why a shop cannot keep a day. The customer reads it like this. */
export const SHOP_REASONS = [
  { value: "green_late", label: "The green coffee did not arrive in time" },
  { value: "repair", label: "The roaster needs a repair" },
  { value: "bad_batch", label: "This batch did not turn out well" },
  { value: "illness", label: "We are ill" },
  { value: "other", label: "Something else" },
] as const;
export type ShopReason = (typeof SHOP_REASONS)[number]["value"];
