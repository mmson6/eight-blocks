import type { PlainDate } from "../shared/plain-date";

/** What the mail says about a box. */
export type BoxWord = "moving" | "delivered" | "returning" | "other";
/** What that means for an order. */
export type BoxMeans = BoxWord | "late" | "returned";

/**
 * The mail has fewer words than we need. It never says "late": it moves the day, and the new one is after the last day that we promised. And
 * a box that went back is "delivered", too, to the shop. Its scans on the way back read like any others
 * (https://support.easypost.com/hc/en-us/articles/360044353091-Understanding-Trackers).
 */
export function whatItMeans(
  news: {
    readonly kind: BoxWord;
    readonly note: string | null;
    readonly expectedOn: PlainDate | null;
    /** Where it was scanned. */
    readonly postalCode: string | null;
  },
  box: { readonly isReturning: boolean; readonly expectedOn: PlainDate | null },
  order: {
    readonly promisedUntil: PlainDate | null;
    /** The ZIP codes of the shop and of the customer. */
    readonly from: string | null;
    readonly to: string | null;
  },
): BoxMeans {
  if (news.kind === "delivered") {
    const isBack = box.isReturning || /original sender/i.test(news.note ?? "");
    // "Return to sender" by mistake, and then it was brought all the same.
    const isThere = samePlace(news.postalCode, order.to) && !samePlace(news.postalCode, order.from);
    return isBack && !isThere ? "returned" : "delivered";
  }
  if (news.kind !== "moving") return news.kind;
  if (box.isReturning) return "returning";
  const day = news.expectedOn ?? box.expectedOn;
  return day && order.promisedUntil && day > order.promisedUntil ? "late" : "moving";
}

const samePlace = (a: string | null, b: string | null): boolean =>
  a !== null && b !== null && a.slice(0, 5) === b.slice(0, 5);
