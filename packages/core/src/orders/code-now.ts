import { type OrderNow, placeOf } from "./order-now";
import type { Fulfillment } from "./transitions";

/**
 * What a code means that somebody shows at the counter. here: hand it over. waits: it is not roasted yet. picked_up: somebody has it already.
 * replaced: another bag goes out for it, with the same code. by_mail: it goes there in a box. cancelled, stopped: nobody gets this one.
 */
export type CodeNow = "here" | "waits" | "picked_up" | "replaced" | "by_mail" | "cancelled" | "stopped";

export function codeNow(now: OrderNow<unknown>, get: Fulfillment): CodeNow {
  const place = placeOf(now);
  switch (place.is) {
    case "with_them":
      return "picked_up";
    case "cancelled":
    case "refunded":
      return "cancelled";
    case "never_had_it":
      if (place.because !== "never_left") return "picked_up";
      return place.instead === "money" ? "cancelled" : "replaced";
    default:
      if (get !== "pickup") return "by_mail";
      if (place.is === "stays_in_shop") return "stopped";
      return place.is === "in_a_roast" ? "waits" : "here";
  }
}
