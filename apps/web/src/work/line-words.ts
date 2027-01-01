import type { BoxToShip, OrderPlace, WorkLine } from "@eightblocks/contracts";
import { type InTheMail, isRoasted, placeOf } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";

interface Stand {
  readonly words: string;
  readonly tone?: "look" | "good" | "bad";
}
/** What they get in its place. Its bags are nobody's now. */
const instead = (now: { readonly instead: "new_bag" | "money" }): Stand => ({
  words: w.WHY_NOBODYS[now.instead === "money" ? "money_back" : "new_bag"],
});
function inTheMail(box: InTheMail): Stand {
  if (box.is === "goes_back") return { words: "On its way back to you", tone: "look" };
  return box.is === "late_in_the_mail"
    ? { words: "Late in the mail", tone: "look" }
    : { words: "On its way" };
}
const nobodyCame = (): Stand => ({ words: "Nobody came" });
const setAside: Stand = { words: "Set it aside", tone: "look" };
const roasted = (_: unknown, o: WorkLine): Stand =>
  o.get === "pickup" ? setAside : { words: o.label ? "Label printed" : "Ready to ship" };

const STAND: w.Says<OrderPlace, [WorkLine, string], Stand> = {
  waits_for_address: () => ({ words: "A gift without an address", tone: "look" }),
  from_the_shelf: (_, o) => (o.get === "pickup" ? setAside : { words: "To ship", tone: "look" }),
  in_a_roast: ({ on, isOver }, _, today) => {
    if (isOver) return { words: "Not roasted yet", tone: "bad" };
    return on === today
      ? { words: "Roasting today", tone: "look" }
      : { words: `In ${w.day(on, today)} roast`, tone: "good" };
  },
  roasted,
  came_back: (now, o) => (isRoasted(now) ? roasted(now, o) : { words: "The box came back", tone: "look" }),
  ready: () => ({ words: "Waiting for pickup" }),
  // Its customer knows about the stop.
  stays_in_shop: (_, o) => ({
    words: o.get === "pickup" ? "Do not hand it over" : "Do not send it",
    tone: "bad",
  }),
  on_its_way: inTheMail,
  late_in_the_mail: inTheMail,
  goes_back: inTheMail,
  given_up: ({ box }) => inTheMail(box),
  with_them: (_, o) => ({ words: o.get === "pickup" ? "Picked up" : "Delivered" }),
  never_had_it: instead,
  left_all_the_same: instead,
  still_there: nobodyCame,
  given_away: nobodyCame,
  cancelled: () => ({ words: "Cancelled" }),
  refunded: () => ({ words: "Money went back" }),
};

/** Where an order stands, from the side of the shop: a word and how loud it is. */
export function standOf(o: WorkLine, today: string): Stand {
  const place = placeOf(o.state);
  const isBack = place.is === "came_back" && !isRoasted(place);
  // A bag that has to stay, or that came back, says more. And with one of two coffees stopped the other one goes on.
  const isAsked = o.state.is === "asks" && o.state.about !== "stop";
  return isAsked && !isBack && place.is !== "stays_in_shop"
    ? { words: "Waits for their answer", tone: "look" }
    : w.say(STAND, place, o, today);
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
