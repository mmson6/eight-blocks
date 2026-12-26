import { addDays, type PlainDate } from "../shared/plain-date";

// How much coffee a business needs. All of it comes in bags of one size.

export const BAG_LB = 5;
export const BAG_GRAMS = 2268;
/** Cups of 8 oz that one bag makes, with about 19 g in each. */
export const CUPS_OF_A_BAG = 120;
/** Bags of one coffee in one order. More than that is a call, not a click. */
export const MOST_BAGS = 200;

const WORKDAYS_OF_TWO_WEEKS = 10;

export interface GoodStart {
  readonly bags: number;
  readonly everyWeeks: 2 | 4;
  readonly cups: number;
}
/** "A good start for 12 people" (Web 13.9): one cup a workday for everybody, and never coffee for more than four weeks. */
export function goodStart(drinkers: number): GoodStart {
  if (!Number.isInteger(drinkers) || drinkers < 1) throw new RangeError("Somebody has to drink it");
  const cups = drinkers * WORKDAYS_OF_TWO_WEEKS;
  if (cups * 2 <= CUPS_OF_A_BAG) return { bags: 1, everyWeeks: 4, cups: CUPS_OF_A_BAG };
  const bags = Math.ceil(cups / CUPS_OF_A_BAG);
  return { bags, everyWeeks: 2, cups: bags * CUPS_OF_A_BAG };
}

/** At an event people drink two cups, and some coffee is left over (Web 13.13). */
export const CUPS_OF_A_GUEST = 2;
export const bagsForEvent = (people: number): number =>
  Math.max(1, Math.ceil((people * CUPS_OF_A_GUEST) / CUPS_OF_A_BAG));

/** A roaster hears about an event a week before the roast. */
export const EVENT_NOTICE_DAYS = 7;
export const askEventBy = (roastOn: PlainDate): PlainDate => addDays(roastOn, -EVENT_NOTICE_DAYS);

/** What of a price list goes to an event: something everybody likes, and one bag without caffeine if there is one. */
export function coffeeForEvent<C extends { readonly decaf: boolean; readonly forEverybody: boolean }>(
  bags: number,
  list: readonly C[],
): readonly { readonly coffee: C; readonly bags: number }[] {
  const main = list.find((c) => c.forEverybody && !c.decaf) ?? list.find((c) => !c.decaf) ?? list[0];
  if (!main) return [];
  const decaf = main.decaf ? undefined : list.find((c) => c.decaf);
  return bags >= 2 && decaf
    ? [
        { coffee: main, bags: bags - 1 },
        { coffee: decaf, bags: 1 },
      ]
    : [{ coffee: main, bags }];
}
