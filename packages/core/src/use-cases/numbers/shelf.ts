import { priceChange } from "../../business/kept";
import type { Cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import type { OpenNumbers } from "./open";

// What the numbers say on the shelf of a shop (Web 8.1, 8.2, 8.16, 8.21): the same sums as on "What one bag keeps", so
// no page of ours says another number about the same bag.

/** What one bag leaves at the counter, and here from somebody we brought: again, and the first time. */
export interface BagKeeps {
  readonly counter: Cents;
  readonly again: Cents;
  readonly first: Cents;
}
type Bag = string | readonly { readonly coffeeId: string; readonly grams: number }[];

/** `of`: a coffee, or the coffees of a set that is not saved yet. Null: a price of green is missing. */
export function bagKeeps(
  { book, shop }: OpenNumbers,
  of: Bag,
  size: { readonly grams?: number; readonly price: Cents },
): BagKeeps | null {
  const card = { rateBps: shop.here.rateBps, fixed: shop.here.fixed };
  const counter = book.bagAt(of, { ...size, place: "counter" });
  const here = (commissionBps: number) =>
    book.bagAt(of, { ...size, place: "eightblocks", card, commissionBps });
  const [again, first] = [here(shop.here.againBps), here(shop.here.firstBps)];
  return counter && again && first ? { counter: counter.left, again: again.left, first: first.left } : null;
}

export interface CoffeeInNumbers {
  /** By size. */
  readonly keeps: ReadonlyMap<string, BagKeeps | null>;
  readonly lossBps: number;
  readonly lots: readonly {
    readonly id: string;
    readonly name: string;
    readonly code: string | null;
    readonly shareBps: number;
    readonly centsPerLb: Cents | null;
    /** By the books. Null: nobody counted or bought. */
    readonly onHandLb: number | null;
  }[];
  /** The importer has no more of its green, and this is the day on which the last of it is roasted. */
  readonly greenEndsOn: PlainDate | null;
}
export function shelfNumbers(at: OpenNumbers): ReadonlyMap<string, CoffeeInNumbers> {
  const { book, desk, today } = at;
  const ending = at.lotPlans().filter((l) => l.isLast && l.runsOutOn !== null && l.runsOutOn <= at.until);
  return new Map(
    book.facts.coffees.map((c) => {
      const ends = ending
        .filter((l) => c.madeOf.some((m) => m.lotId === l.lotId))
        .map((l) => l.runsOutOn as PlainDate)
        .sort();
      return [
        c.id,
        {
          keeps: new Map(
            c.sizes.map((s) => [
              s.id,
              s.price > 0 ? bagKeeps(at, c.id, { grams: s.grams, price: s.price }) : null,
            ]),
          ),
          lossBps: c.lossBps,
          lots: c.madeOf.flatMap((m) => {
            const lot = desk.lots.find((l) => l.id === m.lotId);
            return lot
              ? [
                  {
                    id: lot.id,
                    name: lot.name,
                    code: lot.code,
                    shareBps: m.shareBps,
                    centsPerLb: book.greenPrice(lot.id, today),
                    onHandLb: book.onHand(lot.id, today),
                  },
                ]
              : [];
          }),
          greenEndsOn: ends[0] ?? null,
        },
      ] as const;
    }),
  );
}

/** What a new price does to a bag at the counter, and how many of a hundred may then be lost (Web 8.16). */
export const priceLook = (
  at: OpenNumbers,
  lines: readonly {
    readonly id: string;
    readonly grams: number;
    readonly now: Cents;
    readonly after: Cents;
  }[],
) =>
  new Map(
    lines.flatMap((l) => {
      const before = at.book.bagAt(l.id, { place: "counter", grams: l.grams, price: l.now })?.left;
      const then = at.book.bagAt(l.id, { place: "counter", grams: l.grams, price: l.after })?.left;
      if (before === undefined || then === undefined) return [];
      const canLose = then > before && before > 0 ? priceChange(before, then, 100).canLose : null;
      return [[l.id, { before, then, canLose }] as const];
    }),
  );
