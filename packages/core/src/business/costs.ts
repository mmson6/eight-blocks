import { type Cents, cents } from "../shared/money";
import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";
import { perDay, type RegularCost } from "./kept";

/**
 * What a payment does to "kept". Money that leaves the bank is not always a cost of that week.
 *
 * - `week`: counts when it is paid, unless it comes back by itself or lasts for years
 * - `bag`: already counted with each bag that is sold, so the invoice must not count again
 * - `never`: it was never the shop's money (sales tax), or it is the owner's own share
 */
export type Treatment = "week" | "bag" | "never";

/** The same list as `expense.category` in the database. A test compares the two. */
export const TREATMENT = {
  green: "bag",
  bags_labels: "bag",
  postage: "bag",
  rent: "week",
  wages: "week",
  power_gas: "week",
  repairs: "week",
  software: "week",
  phone_internet: "week",
  cleaning: "week",
  accountant: "week",
  insurance: "week",
  license: "week",
  equipment: "week",
  marketing: "week",
  other: "week",
  loan_interest: "week",
  loan_payback: "never",
  owner_pay: "never",
  sales_tax: "never",
  income_tax: "never",
} as const satisfies Record<string, Treatment>;

export type CostKind = keyof typeof TREATMENT;

/** From this price on the screen asks: "How many years will it last?" */
export const ASK_YEARS_FROM = cents(50_000);

export interface Payment {
  readonly kind: CostKind;
  /** Negative when money came back. */
  readonly amountCents: Cents;
  readonly paidOn: PlainDate;
  /** A payment of a regular cost. The regular cost is already spread over the year. */
  readonly isRegular: boolean;
  /** A grinder, a roaster: counted bit by bit over the years it lasts. Null counts it at once. */
  readonly lastsYears: number | null;
}

export interface DatedCost extends RegularCost {
  /** Null: it has always been there. */
  readonly startsOn: PlainDate | null;
  readonly endsOn: PlainDate | null;
}

export interface Costs {
  /** Rent, wages and the like, and the part of lasting things that belongs to these days. */
  readonly shop: Cents;
  readonly oneOffs: Cents;
}

const later = (a: PlainDate, b: PlainDate | null): PlainDate => (b !== null && b > a ? b : a);
const earlier = (a: PlainDate, b: PlainDate | null): PlainDate => (b !== null && b < a ? b : a);
const daysIn = (from: PlainDate, to: PlainDate): number => Math.max(0, daysBetween(from, to) + 1);

/** The costs that belong to the `days` days from `from` on, whatever left the bank in them. */
export function costsOf(
  from: PlainDate,
  days: number,
  regular: readonly DatedCost[],
  payments: readonly Payment[],
): Costs {
  const to = addDays(from, days - 1);
  let shop = 0;
  let oneOffs = 0;
  for (const cost of regular) {
    shop += perDay(cost) * daysIn(later(from, cost.startsOn), earlier(to, cost.endsOn));
  }
  for (const p of payments) {
    if (p.isRegular || TREATMENT[p.kind] !== "week") continue;
    if (p.lastsYears === null) {
      if (p.paidOn >= from && p.paidOn <= to) oneOffs += p.amountCents;
      continue;
    }
    const life = Math.round(p.lastsYears * 365);
    const inside = daysIn(later(from, p.paidOn), earlier(to, addDays(p.paidOn, life - 1)));
    shop += (p.amountCents * inside) / life;
  }
  return { shop: cents(Math.round(shop)), oneOffs: cents(oneOffs) };
}

/** A bill that differs each month (power, gas) counts with the average of its last twelve. */
export function usualBill(bills: readonly Cents[]): Cents | null {
  const recent = bills.slice(-12);
  if (recent.length === 0) return null;
  return cents(Math.round(recent.reduce((sum, b) => sum + b, 0) / recent.length));
}
