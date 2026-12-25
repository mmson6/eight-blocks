import { applyRate, type Cents, cents } from "../shared/money";
import { addDays, addMonths, nextWorkday, type PlainDate, plainDate } from "../shared/plain-date";

/**
 * Reminders and sums, not advice. We never file anything. Rates, limits and dates come in as data,
 * because each state has its own and they change.
 */
export interface SalesTaxRules {
  /** Day of the month after the period, 20 in Illinois. */
  readonly dueDay: number;
  /** Average monthly tax above which the state asks for monthly returns, and above which quarterly. */
  readonly monthlyAbove: Cents;
  readonly quarterlyAbove: Cents;
  /** Kept by the shop for filing on time. */
  readonly onTimeDiscountBps: number;
  readonly onTimeDiscountCap: Cents;
  readonly holidays: readonly PlainDate[];
}

/** The return for a period that ends on `periodEnd` is due on this day. */
export function salesTaxDueOn(periodEnd: PlainDate, rules: SalesTaxRules): PlainDate {
  const firstOfNext = addDays(periodEnd, 1);
  if (!firstOfNext.endsWith("-01")) throw new RangeError("A tax period ends on the last day of a month");
  const due = plainDate(`${firstOfNext.slice(0, 8)}${String(rules.dueDay).padStart(2, "0")}`);
  return nextWorkday(due, rules.holidays);
}

/** What the state usually asks for at this size. The state's letter decides, not this. */
export function usualFiling(averageMonthlyTax: Cents, rules: SalesTaxRules): "month" | "quarter" | "year" {
  if (averageMonthlyTax > rules.monthlyAbove) return "month";
  return averageMonthlyTax >= rules.quarterlyAbove ? "quarter" : "year";
}

export interface SalesTaxInput {
  /** Everything sold, without tax: counter, own website, cafés, and Hereabouts while the shop files it. */
  readonly sold: Cents;
  /** Part of `sold`: to cafés and shops that sell it on. See `wholesaleForTax`. */
  readonly resale: Cents;
  /** Part of `sold` that is taxed like everything else: drinks, food to eat now, mugs, filters. */
  readonly general: Cents;
  /** Coffee beans count as groceries. */
  readonly groceryRateBps: number;
  readonly generalRateBps: number;
}

/** One return, in whole dollars like the form. Names in brackets are the lines of Illinois ST-1. */
export interface SalesTaxSheet {
  /** (1) Everything that came in, the tax included. */
  readonly tookIn: Cents;
  /** (2) What comes off: sales for resale, and the tax itself. */
  readonly comesOff: Cents;
  /** (3) What is taxed. */
  readonly taxed: Cents;
  /** (4a, 4b) */
  readonly general: Cents;
  readonly generalTax: Cents;
  /** (5c, 5d) */
  readonly groceries: Cents;
  readonly groceriesTax: Cents;
  /** (10) For filing on time. */
  readonly discount: Cents;
  /** (25) */
  readonly toPay: Cents;
}

export interface WholesaleBuyer {
  readonly name: string;
  /** A café sells the coffee on. An office drinks it, so its coffee is taxed. */
  readonly sellsItOn: boolean;
  /** The day on the resale certificate, Form CRT-61. */
  readonly certificateFrom: PlainDate | null;
  /** What went to them in the period. Asked only of those who drink it. */
  readonly bought: Cents | null;
}

/** A resale certificate is renewed at least every three years. */
export const certificateGoodUntil = (from: PlainDate): PlainDate => addMonths(from, 36);

/**
 * How much of the wholesale coffee comes off the form, and what the page still asks. A missing
 * certificate changes no number, because the state accepts other proof too, but the page names it.
 */
export function wholesaleForTax(wholesale: Cents, buyers: readonly WholesaleBuyer[], on: PlainDate) {
  const taxed = cents(buyers.reduce((sum, buyer) => sum + (buyer.sellsItOn ? 0 : (buyer.bought ?? 0)), 0));
  if (taxed > wholesale) throw new RangeError("Offices cannot have bought more than all wholesale together");
  const names = (list: readonly WholesaleBuyer[]) => list.map((buyer) => buyer.name);
  return {
    resale: cents(wholesale - taxed),
    taxed,
    certificateMissing: names(
      buyers.filter(
        ({ sellsItOn, certificateFrom }) =>
          sellsItOn && (certificateFrom === null || certificateGoodUntil(certificateFrom) < on),
      ),
    ),
    amountMissing: names(buyers.filter((buyer) => !buyer.sellsItOn && buyer.bought === null)),
  };
}

/** The form wants whole dollars: under 50 cents falls away, from 50 cents on it is one more. */
const wholeDollars = (amount: number): Cents => cents(Math.floor((amount + 50) / 100) * 100);

/**
 * One return. A rate can change in the middle of a period, on January 1 and July 1: then each part comes with its own,
 * and every month counts with the rate it had.
 */
export function salesTaxSheet(
  input: SalesTaxInput | readonly SalesTaxInput[],
  rules: SalesTaxRules,
): SalesTaxSheet {
  const byRate = new Map<string, { sold: number; resale: number; general: number; rates: SalesTaxInput }>();
  for (const part of Array.isArray(input) ? (input as readonly SalesTaxInput[]) : [input as SalesTaxInput]) {
    const key = `${part.groceryRateBps} ${part.generalRateBps}`;
    const before = byRate.get(key) ?? { sold: 0, resale: 0, general: 0, rates: part };
    byRate.set(key, {
      sold: before.sold + part.sold,
      resale: before.resale + part.resale,
      general: before.general + part.general,
      rates: part,
    });
  }
  const sum = { sold: 0, resale: 0, general: 0, generalTax: 0, groceriesTax: 0 };
  for (const part of byRate.values()) {
    const sold = wholeDollars(part.sold);
    const resale = wholeDollars(part.resale);
    const general = wholeDollars(part.general);
    if (resale > sold) throw new RangeError("Sales for resale cannot be more than everything sold");
    if (general > sold - resale)
      throw new RangeError("Drinks, food and mugs cannot be more than what is taxed");
    sum.sold += sold;
    sum.resale += resale;
    sum.general += general;
    sum.generalTax += wholeDollars(applyRate(general, part.rates.generalRateBps));
    sum.groceriesTax += wholeDollars(applyRate(cents(sold - resale - general), part.rates.groceryRateBps));
  }
  const taxed = cents(sum.sold - sum.resale);
  const tax = cents(sum.generalTax + sum.groceriesTax);
  const discount = wholeDollars(Math.min(applyRate(tax, rules.onTimeDiscountBps), rules.onTimeDiscountCap));
  return {
    tookIn: cents(sum.sold + tax),
    comesOff: cents(sum.resale + tax),
    taxed,
    general: cents(sum.general),
    generalTax: cents(sum.generalTax),
    groceries: cents(taxed - sum.general),
    groceriesTax: cents(sum.groceriesTax),
    discount,
    toPay: cents(tax - discount),
  };
}

/**
 * Who files the tax on orders from Hereabouts. In Illinois the shops do, until everything sold
 * through us there in twelve months, all shops together, reaches the limit. Then we do, and the
 * shops leave these orders out. The state wants the question asked again every quarter (bulletin
 * FY 2026-12). The first day of our duty, and whether it ends again, is for the accountant.
 */
export function whoFiles(soldInTwelveMonths: Cents, marketplaceFrom: Cents): "roastery" | "hereabouts" {
  return soldInTwelveMonths >= marketplaceFrom ? "hereabouts" : "roastery";
}

/** Part of what was kept that the owner puts aside for income tax. The owner or accountant sets the rate. */
export function putAside(kept: Cents, rateBps: number): Cents {
  return kept <= 0 ? cents(0) : applyRate(kept, rateBps);
}
