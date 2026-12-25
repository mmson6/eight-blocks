import { addDays, type PlainDate } from "../shared/plain-date";

/**
 * The papers a shop sends for its food license (Web 6.6). Which town or county gives which paper, and until
 * when it counts: docs/OWNERS.md, "Which paper is the right one".
 */
export type FoodPaperKind = "retail_food" | "wholesale_food" | "renewal_receipt";

export interface FoodPaper {
  readonly kind: FoodPaperKind;
  /** Somebody of us compared it with the page. */
  readonly approved: boolean;
  /** The last day of the license. Of a receipt: the last day of the license it renews. Null: it names none. */
  readonly validUntil: PlainDate | null;
}

/** So much longer an old license counts here once its renewal is paid **(proposed)**. */
export const RECEIPT_DAYS = 30;

/**
 * What `missingToOpen` and `mayTakeOrders` want to know about the license.
 *
 * It has to be the one for retail. Whoever buys here drinks the coffee, so every order is a retail sale, a
 * mailed one too. A license for wholesale alone is not enough, and the shop reads why (`wholesaleOnly`).
 *
 * Around Chicago a license ends for everybody on the same day, often December 31, and the new paper comes
 * weeks later. So the receipt of the renewal carries the old license 30 days further, once.
 */
export function licenseOf(papers: readonly FoodPaper[]): {
  readonly approved: boolean;
  readonly validUntil: PlainDate | null;
  readonly wholesaleOnly: boolean;
} {
  const good = papers.filter((p) => p.approved);
  const retail = good.filter((p) => p.kind === "retail_food");
  if (retail.length === 0) {
    const wholesaleOnly = good.some((p) => p.kind === "wholesale_food");
    return { approved: false, validUntil: null, wholesaleOnly };
  }
  const ends = retail.map((p) => p.validUntil);
  const last = ends.includes(null) ? null : ((ends.sort().at(-1) ?? null) as PlainDate | null);
  const renewed = last !== null && good.some((p) => p.kind === "renewal_receipt" && p.validUntil === last);
  return {
    approved: true,
    validUntil: last !== null && renewed ? addDays(last, RECEIPT_DAYS) : last,
    wholesaleOnly: false,
  };
}
