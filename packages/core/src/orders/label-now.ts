import { addDays, type PlainDate } from "../shared/plain-date";

/** Why a box with a label on it must not go out like this. part: only one of its coffees was stopped, and it was packed before. */
export type WhyItStays = "stopped" | "part" | "money_back" | "new_bag";

/**
 * What whoever packs has to know about a box that is still in the shop (roasters 3.10 to 3.24). It is decided here for the website and for the app. Where
 * the order of it stands is `orderNow`.
 */
export type LabelNow<Moment = Date> =
  | { readonly is: "to_print" }
  /** It has no label yet, and should have left before today. */
  | { readonly is: "late"; readonly leavesOn: string }
  /** It waited on the shelf, and goes by mail now. */
  | { readonly is: "after_all" }
  /** It came back, and goes to another address. */
  | { readonly is: "new_address" }
  /** USPS makes its label. That takes some seconds, or hours when nobody answers there. */
  | { readonly is: "is_made" }
  /** `url` null: it was deleted with everything else about this order. */
  | { readonly is: "printed"; readonly url: string | null; readonly at: Moment }
  /** Its label is two days old, and nobody has seen the box. */
  | { readonly is: "not_scanned"; readonly url: string | null; readonly at: Moment }
  /** `url` null: USPS still makes its label. */
  | { readonly is: "must_stay"; readonly why: WhyItStays; readonly url: string | null };

const NOT_SCANNED_DAYS = 2;
export function labelNow<Moment>(o: {
  readonly today: PlainDate;
  /** null: nobody has pressed "Print". `label` null: USPS makes it. */
  readonly box: {
    readonly label: { readonly url: string | null; readonly at: Moment; readonly on: PlainDate } | null;
  } | null;
  readonly stays: WhyItStays | null;
  readonly leavesOn: PlainDate | null;
  /** Mailed after all, or once more to another address. */
  readonly again: "ship_instead" | "send_again" | null;
}): LabelNow<Moment> {
  const { box, leavesOn } = o;
  if (o.stays) return { is: "must_stay", why: o.stays, url: box?.label?.url ?? null };
  if (box?.label) {
    const { url, at, on } = box.label;
    return { is: on <= addDays(o.today, -NOT_SCANNED_DAYS) ? "not_scanned" : "printed", url, at };
  }
  if (box) return { is: "is_made" };
  if (leavesOn && leavesOn < o.today) return { is: "late", leavesOn };
  if (o.again === "send_again") return { is: "new_address" };
  return { is: o.again === "ship_instead" ? "after_all" : "to_print" };
}

/** Nobody has pressed "Print" for it. */
export const needsLabel = (now: LabelNow<unknown>): boolean =>
  ["to_print", "late", "after_all", "new_address"].includes(now.is);
/** It has no label in hand, whether somebody has asked for one or not. */
export const waitsForLabel = (now: LabelNow<unknown>): boolean => needsLabel(now) || now.is === "is_made";
/** What the printer gets. null: there is no label yet. */
export const labelOf = (now: LabelNow<unknown>): string | null => ("url" in now ? now.url : null);
