import { certificateUntil } from "../shared/certificate";
import type { PlainDate } from "../shared/plain-date";

// What stands between a roaster and one of its businesses: who brought it, how it pays, and whether it pays sales tax.

/**
 * here: one bill a month from us, for all roasters together, paid by card or bank transfer. month: one bill a month of the
 * roaster, paid to the roaster. delivery: one bill of the roaster for each delivery.
 */
export type Pays = "here" | "month" | "delivery";
export type BroughtBy = "roastery" | "eightblocks";

export interface WholesaleRates {
  readonly firstBps: number;
  readonly laterBps: number;
  /** From this day on the later rate counts. Null: the account is not open yet. */
  readonly firstUntil: PlainDate | null;
}

/** What we take of the coffee. An account that the roaster brought costs nothing, for good. */
export function wholesaleRate(broughtBy: BroughtBy, rates: WholesaleRates, on: PlainDate): number {
  if (broughtBy === "roastery") return 0;
  return rates.firstUntil === null || on < rates.firstUntil ? rates.firstBps : rates.laterBps;
}

/**
 * Whoever drinks the coffee pays sales tax on it, as in any shop. Whoever sells it on does not, but only while the roaster holds
 * its certificate: without one the state takes the sale for a taxed one.
 */
export const paysNoTax = (
  o: { readonly sellsItOn: boolean; readonly certificateFrom: PlainDate | null },
  on: PlainDate,
): boolean =>
  o.sellsItOn &&
  o.certificateFrom !== null &&
  o.certificateFrom <= on &&
  on < certificateUntil(o.certificateFrom);
