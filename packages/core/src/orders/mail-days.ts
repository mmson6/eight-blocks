import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";

// A box on its way: when it comes, and how late it is. USPS never says "late", and it can be silent for days.

export interface OnItsWay {
  readonly today: string;
  /** The days that we had promised. */
  readonly arrives: { readonly from: string; readonly until: string } | null;
  /** The day that USPS names. */
  readonly expectedOn: string | null;
}

/** The day on which it comes: the one that USPS names, or the first of our days that is not over. null: nobody has named one. */
export function comesOn({ today, arrives, expectedOn }: OnItsWay): string | null {
  if (expectedOn && expectedOn >= today) return expectedOn;
  if (!arrives) return expectedOn;
  return arrives.from >= today ? arrives.from : arrives.until;
}

/** How far a box is behind the last day that we had promised. */
export interface LateBox {
  readonly days: number;
  /** The day that USPS names now. null: it has named none, or that one is over, too. */
  readonly now: string | null;
  /** The last day that we had promised. */
  readonly was: string;
  /** From this day on they may choose: a new bag, or the money (`market.parcel_late_days`). */
  readonly chooseFrom: string;
}
/** null: it is in time. */
export function lateBox({ today, arrives, expectedOn }: OnItsWay, lateDays: number): LateBox | null {
  if (!arrives) return null;
  const was = arrives.until as PlainDate;
  const now = expectedOn && expectedOn >= today ? expectedOn : null;
  const behind = (day: string): number => daysBetween(was, day as PlainDate);
  const days = Math.max(behind(today), now ? behind(now) : 0);
  return days > 0 ? { days, now, was, chooseFrom: addDays(was, lateDays) } : null;
}
