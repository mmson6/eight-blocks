import { type Cents, cents } from "../shared/money";
import { addDays, mondayOf, type PlainDate } from "../shared/plain-date";
import { GRAMS_PER_LB } from "./bag";
import { remember, within } from "./by-week";
import type { CoffeeFacts, Facts, HereRow, OrdersRow, SoldRow } from "./facts";
import type { GreenBook } from "./green-book";

/** What a bag with its label costs until the shop has typed its own (docs/NUMBERS.md, part 2). */
const USUAL_PACKAGING = (grams: number): Cents => cents(grams <= 600 ? 70 : grams <= 1500 ? 100 : 120);
/** Bags in one payment, until a file says it better. */
const USUAL_BAGS_PER_ORDER = 1.3;
/** A café pays about half of what the counter takes, until the shop has typed its own price. */
const USUAL_WHOLESALE_SHARE = 0.5;
/** What is usual at a place comes from this many days before. */
const MIX_DAYS = 56;
/** What some bags take. */
export interface Mix {
  readonly beans: number;
  readonly packaging: number;
  readonly bags: number;
  readonly lb: number;
  readonly greenLb: number;
}
export const NOTHING: Mix = { beans: 0, packaging: 0, bags: 0, lb: 0, greenLb: 0 };
export const plus = (a: Mix, b: Mix, times = 1): Mix => ({
  beans: a.beans + b.beans * times,
  packaging: a.packaging + b.packaging * times,
  bags: a.bags + b.bags * times,
  lb: a.lb + b.lb * times,
  greenLb: a.greenLb + b.greenLb * times,
});

export const scaled = (mix: Mix, bags: number): Mix => ({ ...plus(NOTHING, mix, bags / mix.bags), bags });

/** What a bag takes, and a dollar of sales at a place that says no more than its sum. */
export function openMixes(
  facts: Facts,
  book: {
    readonly coffees: ReadonlyMap<string, CoffeeFacts>;
    readonly sold: ReadonlyMap<PlainDate, readonly SoldRow[]>;
    readonly orders: ReadonlyMap<PlainDate, readonly OrdersRow[]>;
    readonly here: ReadonlyMap<PlainDate, readonly HereRow[]>;
    readonly beansIn: GreenBook["beansIn"];
  },
) {
  const { coffees, sold, orders, here, beansIn } = book;
  const typedPackaging = facts.coffees.flatMap((c) =>
    c.sizes.flatMap((s) => (s.packaging === null ? [] : [{ grams: s.grams, cents: s.packaging }])),
  );
  if (facts.wholesale.packaging !== null) {
    typedPackaging.push({
      grams: Math.round(facts.wholesale.bagLb * GRAMS_PER_LB),
      cents: facts.wholesale.packaging,
    });
  }
  /** Bag, valve and label: of this size, else of the one that is nearest, else the usual. A set has one for each part. */
  const packagingOf = (coffeeId: string | null, grams: number): Cents => {
    const coffee = coffees.get(coffeeId ?? "");
    const own = coffee?.sizes.find((s) => Math.abs(s.grams - grams) <= 2)?.packaging;
    if (own !== null && own !== undefined) return own;
    if (coffee && coffee.parts.length > 0) {
      return cents(coffee.parts.reduce((n, p) => n + packagingOf(p.coffeeId, p.grams), 0));
    }
    const near = [...typedPackaging].sort(
      (a, b) => Math.abs(Math.log(a.grams / grams)) - Math.abs(Math.log(b.grams / grams)),
    )[0];
    return near && Math.abs(Math.log(near.grams / grams)) < 0.6 ? near.cents : USUAL_PACKAGING(grams);
  };

  const mixOf = (row: SoldRow): Mix | null => {
    if (row.coffeeId === null || row.grams === null) return null;
    const beans = beansIn(row.coffeeId, row.grams, row.on);
    if (!beans) return null;
    return {
      beans: beans.cents * row.bags,
      greenLb: beans.greenLb * row.bags,
      packaging: packagingOf(row.coffeeId, row.grams) * row.bags,
      bags: row.bags,
      lb: (row.grams / GRAMS_PER_LB) * row.bags,
    };
  };

  /** One bag of each coffee on sale, at its price: until somebody has sold something. */
  const oneOfEach = remember((_: string, monday: PlainDate): { mix: Mix; cents: number } => {
    let mix = NOTHING;
    let sum = 0;
    for (const c of facts.coffees) {
      const size = [...c.sizes].filter((s) => s.price > 0).sort((a, b) => a.grams - b.grams)[0];
      if (!size || c.parts.length > 0) continue;
      const one = mixOf({
        on: monday,
        place: "counter",
        coffeeId: c.id,
        grams: size.grams,
        bags: 1,
        cents: size.price,
      });
      if (!one) continue;
      mix = plus(mix, one);
      sum += size.price;
    }
    return { mix, cents: sum };
  });

  /** What a dollar of sales takes at a place, from the eight weeks before. */
  const perDollar = remember((place: string, until: PlainDate): Mix => {
    const since = addDays(until, 1 - MIX_DAYS);
    const rows = within(sold, since, until);
    const shares = (list: readonly SoldRow[]) => {
      let mix = NOTHING;
      let sum = 0;
      for (const row of list) {
        const one = row.cents > 0 ? mixOf(row) : null;
        if (!one) continue;
        mix = plus(mix, one);
        sum += row.cents;
      }
      return sum > 0 ? plus(NOTHING, mix, 1 / sum) : null;
    };
    const same = shares(rows.filter((r) => r.place === place));
    if (same) return same;
    const retail = shares(rows.filter((r) => r.place !== "wholesale"));
    const each = oneOfEach("", mondayOf(until));
    const usual = retail ?? (each.cents > 0 ? plus(NOTHING, each.mix, 1 / each.cents) : NOTHING);
    if (place !== "wholesale" || usual.lb === 0) return usual;
    // Cafés pay less for a pound, so a dollar of theirs has more beans in it.
    const retailLb = 1 / usual.lb;
    const cafeLb = facts.wholesale.centsPerLb ?? retailLb * USUAL_WHOLESALE_SHARE;
    const bags = 1 / cafeLb / facts.wholesale.bagLb;
    const more = retailLb / cafeLb;
    return {
      beans: usual.beans * more,
      greenLb: usual.greenLb * more,
      lb: 1 / cafeLb,
      bags,
      packaging: bags * packagingOf(null, Math.round(facts.wholesale.bagLb * GRAMS_PER_LB)),
    };
  });

  const bagsPerOrder = remember((place: string, until: PlainDate): number => {
    const since = addDays(until, 1 - MIX_DAYS);
    const count =
      place === "eightblocks"
        ? within(here, since, until).reduce((n, r) => n + r.orders, 0)
        : within(orders, since, until).reduce((n, r) => n + (r.place === place ? r.orders : 0), 0);
    const bags = within(sold, since, until).reduce((n, r) => n + (r.place === place ? r.bags : 0), 0);
    return count >= 10 && bags >= count ? bags / count : USUAL_BAGS_PER_ORDER;
  });

  /** What is mailed at their own website, of all its orders. Without a file: all of it, and nothing for free. */
  const mailedShare = remember((_: string, until: PlainDate): { mailed: number; free: number } => {
    const rows = within(orders, addDays(until, 1 - MIX_DAYS), until).filter((r) => r.place === "website");
    const all = rows.reduce((n, r) => n + r.orders, 0);
    if (all === 0) return { mailed: 1, free: 0 };
    return {
      mailed: rows.reduce((n, r) => n + r.mailed, 0) / all,
      free: rows.reduce((n, r) => n + r.freePostage, 0) / all,
    };
  });

  return { packagingOf, mixOf, oneOfEach, perDollar, bagsPerOrder, mailedShare };
}
