import type { PlainDate } from "../shared/plain-date";

// How a shop, its page in our list and its papers stand. The server asks here and sends the answer as `state`; nobody gets the facts behind it.

/** Why we hold back new orders. `us`: one of us has stopped them. The others end by themselves as soon as the reason is gone. */
export type HeldBecause =
  "license_ran_out" | "agreement_missing" | "details_unconfirmed" | "bank_missing" | "us";

export type ShopNow<Moment = Date> =
  /** It has its page in our list, free of charge. */
  | { readonly is: "page_only" }
  /** It gets ready to sell. */
  | { readonly is: "setting_up" }
  | { readonly is: "open" }
  /** Its owner has made a break. `until` null: until they open again themselves. */
  | {
      readonly is: "paused";
      readonly since: Moment | null;
      readonly until: string | null;
      /** What customers read. */
      readonly note: string | null;
    }
  | {
      readonly is: "held";
      readonly because: HeldBecause;
      /** What one of us wrote, when that is the reason. */
      readonly note: string | null;
      /** Only when that is the reason. */
      readonly licenseEnded: string | null;
    }
  /** Somebody gave notice, and the last day for new orders is over. What is paid goes on (Web 9.6). */
  | { readonly is: "ending"; readonly lastOrderOn: string }
  /** Everything is paid. Its numbers and files stay open to it. */
  | { readonly is: "closed"; readonly on: string | null };

export interface ShopFacts<Moment = Date> {
  readonly status: "page_only" | "onboarding" | "active" | "paused" | "offboarded";
  readonly takesOrders: boolean;
  /** Off from the day after its last one. A break does not touch it. */
  readonly accepts: boolean;
  readonly held: Omit<Extract<ShopNow, { is: "held" }>, "is"> | null;
  readonly pause: Omit<Extract<ShopNow<Moment>, { is: "paused" }>, "is">;
  /** The last day of a notice that is running. */
  readonly lastOrderOn: PlainDate | null;
  readonly leftOn: PlainDate | null;
}

export function shopNow<Moment>(s: ShopFacts<Moment>): ShopNow<Moment> {
  if (s.status === "page_only") return { is: "page_only" };
  if (s.status === "onboarding") return { is: "setting_up" };
  if (s.status === "offboarded") return { is: "closed", on: s.leftOn };
  // Nothing opens again then, whatever else is the matter with it.
  if (s.lastOrderOn && !s.accepts) return { is: "ending", lastOrderOn: s.lastOrderOn };
  if (s.takesOrders) return { is: "open" };
  return s.held ? { is: "held", ...s.held } : { is: "paused", ...s.pause };
}

/** It has never sold anything here. */
export const isNotOpenYet = (now: ShopNow<unknown>): boolean =>
  now.is === "page_only" || now.is === "setting_up";
/** It has opened here and has not left, also while it takes no orders. */
export const isInBusiness = (now: ShopNow<unknown>): boolean => !isNotOpenYet(now) && now.is !== "closed";
/** New orders have ended for good. */
export const hasEnded = (now: ShopNow<unknown>): boolean => now.is === "ending" || now.is === "closed";

/** A page in our list. `theirs`: a roastery says itself what stands there. */
export type ListingNow<Moment = Date> =
  | { readonly is: "draft" }
  | { readonly is: "ours" }
  | { readonly is: "theirs"; readonly takesOrders: boolean }
  /** One of us took it down, or `by` is "owner". */
  | { readonly is: "down"; readonly at: Moment | null; readonly by: string; readonly because: string };
export function listingNow<Moment>(l: {
  readonly status: string;
  /** null: no roastery has it, or the one that had it has left. */
  readonly shop: { readonly takesOrders: boolean } | null;
  readonly removed: Omit<Extract<ListingNow<Moment>, { is: "down" }>, "is">;
}): ListingNow<Moment> {
  if (l.status === "removed") return { is: "down", ...l.removed };
  if (l.shop) return { is: "theirs", takesOrders: l.shop.takesOrders };
  return { is: l.status === "draft" ? "draft" : "ours" };
}

/** A license or a receipt that a shop has sent us. */
export type PaperNow =
  /** One of us has to look at it. `until`: what the shop has typed as its last day. */
  | { readonly is: "waits"; readonly until: string | null }
  /** `until` null: the paper names no end. */
  | { readonly is: "counts"; readonly until: string | null; readonly checkedOn: string | null }
  | { readonly is: "ran_out"; readonly until: string }
  | { readonly is: "refused"; readonly note: string | null };
export function paperNow(p: {
  readonly status: "pending" | "approved" | "rejected";
  readonly until: PlainDate | null;
  readonly note: string | null;
  readonly checkedOn: PlainDate | null;
  readonly today: PlainDate;
}): PaperNow {
  if (p.status === "pending") return { is: "waits", until: p.until };
  if (p.status === "rejected") return { is: "refused", note: p.note };
  if (p.until && p.until < p.today) return { is: "ran_out", until: p.until };
  return { is: "counts", until: p.until, checkedOn: p.checkedOn };
}
