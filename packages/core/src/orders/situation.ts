import { daysBetween, type PlainDate } from "../shared/plain-date";
import type { Overdue } from "./overdue";
import type { OrderStatus } from "./transitions";

// What is true about an order right now, for whoever bought it. It is decided here and nowhere else. The server writes it on every order that it
// sends (`is`), and each page, list and widget has one text for each situation. So a new one does not compile until all of them know what to say.
// Choose a name that can be read: it is what an app shows that is older than the situation.

export const SITUATIONS = [
  /** Begun, and never paid. */
  "not_paid",
  /** Nobody should drink it, and a bag of it is with them or on its way. */
  "do_not_drink",
  /** Every bag of it is from a stopped roast, so it stays in the shop (docs/PROBLEMS.md, part 4). */
  "stays_in_the_shop",
  /** A gift, and nobody has said yet where it goes (docs/FLOWS.md, situation 38). */
  "waits_for_an_address",
  /** The shop has not pressed its button in time: it is not on the shelf yet, or has not left. */
  "not_ready_yet",
  /** The shop has named another hour, before the first one was over. */
  "another_hour",
  "from_the_shelf",
  "in_a_roast",
  "roasted",
  "ready",
  "on_its_way",
  /** The days that we had promised are over, or USPS names a later one. */
  "late_in_the_mail",
  /** USPS brings it back to the shop. */
  "goes_back",
  /** The mail still has it, and another bag comes in its place, or the money. */
  "given_up",
  /** Picked up, or delivered. */
  "with_them",
  /** It is over, and they never had it: another bag came in its place, or the money. */
  "never_had_it",
  /** Nobody came for it. The shop keeps it for one more week. */
  "still_there",
  "given_away",
  "cancelled",
  "refunded",
] as const;
export type Situation = (typeof SITUATIONS)[number];

interface OnItsWay {
  readonly today: string;
  /** The days that we have promised. */
  readonly arrives: { readonly from: string; readonly until: string } | null;
  /** `expectedOn`: the day that USPS names. */
  readonly box: { readonly status: string; readonly expectedOn: string | null } | null;
}
export interface OrderFacts extends OnItsWay {
  readonly status: OrderStatus;
  /** Its roast was stopped for safety, and a bag of it is with them or on its way to them. */
  readonly isUnsafe: boolean;
  /** Every bag of it is from a stopped roast. */
  readonly isAllStopped: boolean;
  readonly waitsForAddress: boolean;
  /** Whether the shop is behind (`overdue`). */
  readonly late: Overdue;
  /** The shop has named another hour. */
  readonly newTime: boolean;
  readonly roastOn: string | null;
  /** They never had it, and another bag comes for it, or the money. */
  readonly isReplaced: boolean;
  /** So long it waits after the last day. */
  readonly keptUntil: string | null;
}

export function situationOf(o: OrderFacts): Situation {
  if (o.isUnsafe && !o.isReplaced && ["shipped", "fulfilled"].includes(o.status)) return "do_not_drink";
  if (o.isAllStopped && isInTheShop(o.status)) return "stays_in_the_shop";
  switch (o.status) {
    case "draft":
      return "not_paid";
    case "placed":
    case "scheduled":
    case "roasted":
      if (o.status === "placed" && o.waitsForAddress) return "waits_for_an_address";
      if (o.late !== "on_time") return "not_ready_yet";
      if (o.newTime) return "another_hour";
      if (o.status === "roasted") return "roasted";
      return o.roastOn ? "in_a_roast" : "from_the_shelf";
    case "ready":
      return "ready";
    case "shipped":
      if (o.isReplaced) return "given_up";
      if (comesBack(o)) return "goes_back";
      return lateBox(o) ? "late_in_the_mail" : "on_its_way";
    case "fulfilled":
      return o.isReplaced ? "never_had_it" : "with_them";
    case "expired":
      return o.keptUntil !== null && o.keptUntil >= o.today ? "still_there" : "given_away";
    case "cancelled":
    case "refunded":
      return o.status;
  }
}

const IN_THE_SHOP: readonly string[] = ["placed", "scheduled", "roasted", "ready", "expired"];
/** Nobody has handed anything of it over, and the mail has not got it. */
export const isInTheShop = (status: string): boolean => IN_THE_SHOP.includes(status);

// ---- A box on its way ----

/** How far a box is behind the last day that we had promised. */
export interface LateBox {
  readonly days: number;
  /** The day that USPS names now. null: it has named none, or that one is over, too. */
  readonly now: string | null;
  /** The last day that we had promised. */
  readonly was: string;
}
/** null: it is in time, it is back on its way to the shop, or it is there. USPS never says "late", and it can be silent for days. */
export function lateBox({ today, arrives, box }: OnItsWay): LateBox | null {
  if (!arrives || !box || !["in_transit", "late"].includes(box.status)) return null;
  const was = arrives.until;
  const now = box.expectedOn && box.expectedOn >= today ? box.expectedOn : null;
  const behind = (day: string) => daysBetween(was as PlainDate, day as PlainDate);
  const days = Math.max(behind(today), now ? behind(now) : 0);
  return days > 0 ? { days, now, was } : null;
}
/** The day on which it comes: the one that USPS names, or the first of our days that is not over. null: nobody has named one. */
export function comesOn({ today, arrives, box }: OnItsWay): string | null {
  const named = box?.expectedOn ?? null;
  if (named && named >= today) return named;
  if (!arrives) return named;
  return arrives.from >= today ? arrives.from : arrives.until;
}
/** It goes back to the shop, or is there again. */
export const comesBack = (o: { readonly box: { readonly status: string } | null }): boolean =>
  o.box?.status === "returning" || o.box?.status === "returned";
