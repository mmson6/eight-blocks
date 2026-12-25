import { type PlainDate, plainDate } from "../shared/plain-date";

/** Coffee beans count as groceries. Drinks, food to eat now, mugs and filters are general goods. */
export type TaxedAs = "groceries" | "general";

/** One row of `sales_tax_rate`. */
export interface TaxRate {
  readonly region: string;
  readonly town: string;
  readonly kind: TaxedAs;
  /** The whole rate at that place: the state's part, the transit district's, the county's, the town's. */
  readonly rateBps: number;
  readonly validFrom: PlainDate;
  /** The day one of us last looked it up. */
  readonly checkedOn: PlainDate;
}

export interface Place {
  readonly region: string;
  readonly town: string;
}

const plain = (name: string): string => name.trim().toLowerCase();
const same = (a: string, b: string): boolean => plain(a) === plain(b);

/**
 * The rate of a town on a day. Neighbors differ: Chicago takes 1.50% on coffee beans, Evanston next door
 * 2.50%, because since January 2026 a town may add 1% of its own on groceries, and most suburbs do.
 *
 * Null: nobody has looked this town up. Then a shop there does not open (`missingToOpen`). We never take
 * the rate of the town next door, because the shop would file the wrong amount.
 */
export function taxRateOn(
  rates: readonly TaxRate[],
  place: Place,
  kind: TaxedAs,
  day: PlainDate,
): number | null {
  const now = rates
    .filter((r) => same(r.region, place.region) && same(r.town, place.town))
    .filter((r) => r.kind === kind && r.validFrom <= day)
    .sort((a, b) => (a.validFrom < b.validFrom ? 1 : -1))[0];
  return now?.rateBps ?? null;
}

/**
 * Towns change their rates on January 1 and July 1, and the state says so in November and May. So on
 * December 1 and June 1 one of us looks up every town with an open shop. This is the list of the towns
 * that are still to do, on any day.
 */
export function townsToLookUp(rates: readonly TaxRate[], open: readonly Place[], today: PlainDate): Place[] {
  const year = Number(today.slice(0, 4));
  const since = [`${year}-12-01`, `${year}-06-01`, `${year - 1}-12-01`].find((d) => d <= today) as string;
  const from = plainDate(since);
  const seen = new Set<string>();
  return open.filter((place) => {
    const key = `${plain(place.region)}/${plain(place.town)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return !rates.some(
      (r) => same(r.region, place.region) && same(r.town, place.town) && r.checkedOn >= from,
    );
  });
}
