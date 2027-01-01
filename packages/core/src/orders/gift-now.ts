import { type InTheMail, type OrderNow, type OrderPlace, placeOf, waitsForThem } from "./order-now";
import type { Fulfillment } from "./transitions";

/**
 * What somebody may know who gets an order as a gift (Web 12.12). Never about money, and not what whoever gives it was asked. So their page gets
 * this, and not the state of the order.
 */
export type GiftNow =
  /** Nobody has said where it goes. */
  | { readonly is: "waits_for_address" }
  /** The shop roasts and packs it. */
  | { readonly is: "is_made" }
  /** It cannot leave the shop, and the giver says what happens now. */
  | { readonly is: "held" }
  /** `due`: the day that USPS names. */
  | { readonly is: "on_its_way"; readonly due: string | null }
  | { readonly is: "late_in_the_mail"; readonly now: string | null; readonly was: string }
  /** The mail could not bring it, and the giver says what happens now. `isThere`: it is at the shop already. */
  | { readonly is: "comes_back"; readonly isThere: boolean }
  /** After that the giver may pick it up. */
  | { readonly is: "giver_picks_it_up" }
  | { readonly is: "giver_has_it" }
  | { readonly is: "with_them" }
  | { readonly is: "over"; readonly wasSent: boolean }
  /** It is with them or on its way to them, and nobody should drink it. `another`: another bag comes for it. */
  | { readonly is: "do_not_drink"; readonly another: boolean };

interface Bag {
  readonly state: OrderNow<unknown>;
  readonly get: Fulfillment;
}
/** `another`: something was wrong with the first one, and this one comes for it. From then on that one is their gift. */
export function giftNow(first: Bag, another: Bag | null = null): GiftNow {
  const one = bagNow(first);
  if (!another) return one;
  const two = bagNow(another);
  // What they have at home could hurt them. Once the new one is there, it is the better news.
  const isWarned = one.is === "do_not_drink" && two.is !== "do_not_drink" && two.is !== "with_them";
  return isWarned ? { is: "do_not_drink", another: true } : two;
}

function bagNow({ state, get }: Bag): GiftNow {
  if (state.is === "do_not_drink") return { is: "do_not_drink", another: false };
  const place = placeOf(state);
  const isAsked = waitsForThem(state);
  switch (place.is) {
    case "waits_for_address":
      return { is: "waits_for_address" };
    case "on_its_way":
    case "late_in_the_mail":
    case "goes_back":
      return inTheMail(place);
    case "with_them":
      return { is: get === "pickup" ? "giver_has_it" : "with_them" };
    case "given_up":
      return allTheSame(place.box);
    case "left_all_the_same":
    case "refunded":
      return allTheSame(place.bag);
    case "never_had_it":
      return { is: "over", wasSent: place.because !== "never_left" };
    case "cancelled":
    case "given_away":
      return { is: "over", wasSent: false };
    default:
      if (get === "pickup") return { is: "giver_picks_it_up" };
      if (isAsked && place.is === "came_back") return { is: "comes_back", isThere: true };
      return isAsked || place.is === "stays_in_shop" ? { is: "held" } : { is: "is_made" };
  }
}

function inTheMail(box: InTheMail): GiftNow {
  if (box.is === "goes_back") return { is: "comes_back", isThere: false };
  if (box.is === "on_its_way") return { is: box.is, due: box.isNamed ? box.due : null };
  return { is: box.is, now: box.now, was: box.was };
}
/** The money went back, or another bag comes. A box that had left by then still comes. */
function allTheSame(bag: Extract<OrderPlace<unknown>, { is: "refunded" }>["bag"]): GiftNow {
  if (bag === null || bag.is === "goes_back" || bag.is === "never_came" || bag.is === "is_back")
    return { is: "over", wasSent: bag !== null };
  return bag.is === "with_them" ? { is: "with_them" } : inTheMail(bag);
}
