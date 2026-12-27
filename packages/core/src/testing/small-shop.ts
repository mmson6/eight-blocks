import type { BatchFacts, CoffeeFacts, Facts, SoldRow, TypedTotal } from "../business/facts";
import type { OutlookInput } from "../business/outlook";
import { type Cents, cents } from "../shared/money";
import { type PlainDate, plainDate } from "../shared/plain-date";

// A shop so small that its week can be worked out on paper. Only for tests.

/** Monday, April 12, 2027. */
export const TODAY = plainDate("2027-04-12");
/** The last week that is over. */
export const WEEK = plainDate("2027-04-05");
const MONDAY = plainDate("2025-01-06");
/** No event, no day off, and nothing that comes again. */
export const NOTHING_PLANNED: OutlookInput = { events: [], daysOff: [], openDays: [], everyYear: [] };

/**
 * House: 340 g are 0.7496 lb. The roaster takes 20%, so 0.9370 lb of green go in, at $4.80 a pound: $4.50. The bag
 * costs 70 cents. It sells for $18.
 */
export const HOUSE: CoffeeFacts = {
  id: "house",
  name: "House Espresso",
  roast: "dark",
  onSale: true,
  lossBps: 2000,
  lossFrom: "typed",
  madeOf: [{ lotId: "brazil", shareBps: 10_000 }],
  sizes: [{ id: "h12", label: "12 oz", grams: 340, price: cents(1800), packaging: cents(70), onSale: true }],
  parts: [],
};
export const GUJI: CoffeeFacts = {
  ...HOUSE,
  id: "guji",
  name: "Ethiopia Guji Hambela",
  roast: "light",
  lossBps: 1200,
  madeOf: [{ lotId: "guji-green", shareBps: 10_000 }],
  sizes: [{ id: "g12", label: "12 oz", grams: 340, price: cents(2200), packaging: cents(70), onSale: true }],
};

export function smallShop(more: Partial<Facts> = {}): Facts {
  const free = { rateBps: 0, fixed: cents(0), box: cents(0), freePostage: cents(0) };
  return {
    today: TODAY,
    dailyFrom: plainDate("2026-11-16"),
    sold: [],
    orders: [],
    here: [],
    typed: [],
    other: [],
    covered: [],
    notSold: [],
    coffees: [HOUSE, GUJI],
    lots: [
      {
        id: "brazil",
        name: "Brazil",
        arrived: [{ arrivedOn: MONDAY, pounds: 0, centsPerLb: cents(480) }],
        counts: [],
      },
      {
        id: "guji-green",
        name: "Guji",
        arrived: [{ arrivedOn: MONDAY, pounds: 0, centsPerLb: cents(800) }],
        counts: [],
      },
    ],
    batches: [],
    rates: { counter: free, website: free },
    wholesale: { centsPerLb: null, bagLb: 5, packaging: null },
    drinks: { sells: false, costBps: 3000 },
    regular: [],
    payments: [],
    ...more,
  };
}

export const typed = (
  from: string,
  amount: number,
  o: Partial<TypedTotal> & { readonly days?: number } = {},
): TypedTotal => {
  const { days = 7, ...rest } = o;
  const first = plainDate(from);
  const last = new Date(Date.parse(`${from}T00:00:00Z`) + (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return {
    place: "counter",
    what: "coffee",
    from: first,
    until: plainDate(last),
    cents: cents(amount),
    bags: null,
    ...rest,
  };
};
export const sold = (on: string, bags: number, o: Partial<SoldRow> = {}): SoldRow => ({
  on: plainDate(on),
  place: "counter",
  coffeeId: "house",
  grams: 340,
  bags,
  cents: cents(bags * 1800),
  ...o,
});
/** Batches with this loss, one every day from there on. */
export const batches = (from: string, losses: readonly number[], coffeeId = "house"): BatchFacts[] =>
  losses.map((bps, i) => ({
    on: plainDate(new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10)),
    coffeeId,
    greenLb: 20,
    roastedLb: 20 * (1 - bps / 10_000),
  }));
export const monthly = (name: string, amount: number, o: { startsOn?: string; endsOn?: string } = {}) => ({
  name,
  every: "month" as const,
  amountCents: cents(amount) as Cents,
  startsOn: o.startsOn ? (plainDate(o.startsOn) as PlainDate) : null,
  endsOn: o.endsOn ? (plainDate(o.endsOn) as PlainDate) : null,
});
