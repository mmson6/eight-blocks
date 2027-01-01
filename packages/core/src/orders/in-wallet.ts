import { atLocal, localTime } from "../shared/local-time";
import { addDays, type PlainDate } from "../shared/plain-date";
import { isAtTheCounter } from "./here";
import { type Door, type DoorWindow, windowsOn } from "./hold";
import { KEEP_AFTER_HOLD_DAYS, type OrderState } from "./transitions";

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
export interface WalletOrder extends OrderState {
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

/** `isStopped`: every bag of it. With one of two coffees they still come for the other one. */
export function walletShows(order: WalletOrder, shop: Shop, isStopped: boolean, now: Date): WalletShows {
  if (order.status === "cancelled" || order.status === "refunded") return over("cancelled");
  if (order.status === "fulfilled")
    return over(
      !(order.neverLeft || order.neverCame) ? "picked_up" : order.newBagIsOff ? "cancelled" : "replaced",
    );
  if (order.fulfillment !== "pickup") return over("by_mail");
  if (isStopped) return over("stopped");
  const closes = (open: WalletShows["open"]): Date | null => {
    const last = open?.windows.at(-1);
    return open && last ? atLocal(open.day, last.closes, shop.timeZone) : null;
  };
  if (isAtTheCounter(order, now)) {
    // On its first day the whole day stands there, and not only the hours that are left.
    const { day } = localTime(now, shop.timeZone);
    const next = openFrom(shop, now);
    const open = next?.day === day ? { day, windows: windowsOn(shop, day) } : next;
    const keptUntil =
      order.status === "expired"
        ? addDays(localTime(order.statusSince, shop.timeZone).day, KEEP_AFTER_HOLD_DAYS)
        : order.holdUntil;
    return { face: { is: "ready" }, open, keptUntil, turns: closes(open) };
  }
  if (order.status === "expired") return over("given_up");
  const { pickupFrom } = order;
  // The hour has passed, and the shop has not said that it is ready. Or nobody can make it, and they have not chosen yet. We promise nothing more.
  if (pickupFrom === null || pickupFrom <= now || order.isMissing)
    return { face: { is: "coming", from: null }, open: null, keptUntil: null, turns: null };
  const open = openFrom(shop, pickupFrom);
  return { face: { is: "coming", from: pickupFrom }, open, keptUntil: null, turns: pickupFrom };
}
