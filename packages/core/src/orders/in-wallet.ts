import { atLocal, localTime } from "../shared/local-time";
import { addDays, type PlainDate } from "../shared/plain-date";
import { type Door, type DoorWindow, windowsOn } from "./hold";
import { type OrderNow, type OrderPlace, placeOf, waitsForThem } from "./order-now";
import type { Fulfillment } from "./transitions";

// A pickup as a card in the wallet of a phone (App 5.10): what it says, and until when. A phone may be without a signal for days, and Apple lets
// a card change only now and then. So nothing on it is true only "today" or "now": every hour stands beside its date.

/** replaced: another bag comes instead, with a card of its own. */
export type WalletEnd = "picked_up" | "cancelled" | "by_mail" | "stopped" | "replaced" | "given_up";
export type WalletFace =
  /** `from`: the hour that the shop has named. null: it has not said a new one yet. */
  | { readonly is: "coming"; readonly from: Date | null }
  | { readonly is: "ready" }
  | { readonly is: "over"; readonly how: WalletEnd };

export interface WalletShows {
  readonly face: WalletFace;
  /** The next day on which somebody can come for it, and the hours of that day. */
  readonly open: { readonly day: PlainDate; readonly windows: readonly DoorWindow[] } | null;
  /** The shop keeps it until the end of this day. */
  readonly keptUntil: PlainDate | null;
  /** From then on another day stands there. */
  readonly turns: Date | null;
}

type Shop = Door & { readonly timeZone: string };
export interface WalletOrder {
  readonly state: OrderNow;
  readonly get: Fulfillment;
  readonly pickupFrom: Date | null;
  readonly holdUntil: PlainDate | null;
}

const LOOK_AHEAD_DAYS = 60;
/** The first day with an hour left on which the door is open after this moment, and only those hours. */
function openFrom(shop: Shop, from: Date): WalletShows["open"] {
  const { day, minutes } = localTime(from, shop.timeZone);
  for (let i = 0; i <= LOOK_AHEAD_DAYS; i++) {
    const on = addDays(day, i);
    const windows = windowsOn(shop, on)
      .filter((w) => i > 0 || w.closes > minutes)
      .map((w) => (i === 0 ? { ...w, opens: Math.max(w.opens, minutes) } : w));
    if (windows.length > 0) return { day: on, windows };
  }
  return null;
}
const over = (how: WalletEnd): WalletShows => ({
  face: { is: "over", how },
  open: null,
  keptUntil: null,
  turns: null,
});

/** Why nobody has to come anymore. null: somebody does. */
function endOf(place: OrderPlace, get: Fulfillment): WalletEnd | null {
  switch (place.is) {
    case "with_them":
      return "picked_up";
    case "never_had_it":
    case "left_all_the_same":
    case "given_up":
      return place.instead === "money" ? "cancelled" : "replaced";
    case "cancelled":
    case "refunded":
      return "cancelled";
    case "given_away":
      return "given_up";
    default:
      if (get !== "pickup") return "by_mail";
      return place.is === "stays_in_shop" ? "stopped" : null;
  }
}

export function walletShows(order: WalletOrder, shop: Shop, now: Date): WalletShows {
  const { state, pickupFrom } = order;
  const place = placeOf(state);
  const how = endOf(place, order.get);
  if (how) return over(how);
  const closes = (open: WalletShows["open"]): Date | null => {
    const last = open?.windows.at(-1);
    return open && last ? atLocal(open.day, last.closes, shop.timeZone) : null;
  };
  const isAsked = waitsForThem(state);
  // A bag from the shelf waits there from the first minute.
  const isThere =
    place.is === "ready" || place.is === "still_there" || (place.is === "from_the_shelf" && !isAsked);
  if (isThere) {
    // On its first day the whole day stands there, and not only the hours that are left.
    const { day } = localTime(now, shop.timeZone);
    const next = openFrom(shop, now);
    const open = next?.day === day ? { day, windows: windowsOn(shop, day) } : next;
    const keptUntil = place.is === "still_there" ? (place.until as PlainDate) : order.holdUntil;
    return { face: { is: "ready" }, open, keptUntil, turns: closes(open) };
  }
  // The hour has passed, and the shop has not said that it is ready. Or they have to say first how it goes on. We promise nothing more.
  if (pickupFrom === null || pickupFrom <= now || isAsked)
    return { face: { is: "coming", from: null }, open: null, keptUntil: null, turns: null };
  const open = openFrom(shop, pickupFrom);
  return { face: { is: "coming", from: pickupFrom }, open, keptUntil: null, turns: pickupFrom };
}
