import { type Cents, cents } from "../shared/money";
import {
  addDays,
  daysBetween,
  firstOfMonth,
  lastOfMonth,
  mondayOf,
  monthOf,
  type PlainDate,
} from "../shared/plain-date";
import { type BagResult, GRAMS_PER_LB, greenLbFor, leftOf } from "./bag";
import { costsOf } from "./costs";
import {
  type BatchFacts,
  type CoffeeFacts,
  type Facts,
  type LotFacts,
  OWN_PLACES,
  type OwnPlace,
  PLACES,
  type SalesPlace,
  type SoldRow,
  type SoldWhat,
} from "./facts";
import { greenPriceNow } from "./green";
import { keptFor } from "./kept";
import { LOSS_FROM_BATCHES, LOSS_OF_LEVEL_BPS, usualLoss } from "./roast-loss";

// The whole business of a shop in one book: what was sold where, what it took, what was kept. Everything the pages
// of the numbers show is counted here, from facts that a shop typed, sent as a file, or sold on Eight Blocks. The
// rules in words: docs/NUMBERS.md.

/** How we know a number. `missing`: at least one day has none. */
export type How = "live" | "file" | "typed" | "missing";

export interface PlaceNumbers {
  readonly place: SalesPlace;
  readonly how: How;
  readonly sales: Cents;
  readonly bags: number;
  readonly orders: number;
  readonly beans: Cents;
  readonly packaging: Cents;
  readonly fees: Cents;
  readonly postage: Cents;
  /** Sales less everything that goes with each bag. */
  readonly left: Cents;
}
export interface CoffeeNumbers {
  readonly coffeeId: string;
  readonly sales: Cents;
  readonly bags: number;
  readonly roastedLb: number;
  readonly greenLb: number;
  readonly left: Cents;
}
export type MissingPlace = OwnPlace | "drinks";

export interface PeriodNumbers {
  readonly from: PlainDate;
  readonly until: PlainDate;
  /** Only places this shop sells at. */
  readonly places: readonly PlaceNumbers[];
  /** Only what we know bag by bag. */
  readonly coffees: readonly CoffeeNumbers[];
  readonly sales: Cents;
  readonly beans: Cents;
  readonly packaging: Cents;
  readonly fees: Cents;
  readonly postage: Cents;
  readonly notSold: Cents;
  readonly drinks: { readonly sales: Cents; readonly left: Cents };
  readonly shop: Cents;
  readonly oneOffs: Cents;
  readonly afterBags: Cents;
  readonly kept: Cents;
  readonly keptBps: number;
  readonly greenLb: number;
  readonly roastedLb: number;
  /** Counter, website and Eight Blocks. */
  readonly retailBags: number;
  readonly wholesaleBags: number;
  readonly missing: readonly MissingPlace[];
  /** Something in it is worked out from one typed number. */
  readonly about: boolean;
}

/** What a bag with its label costs until the shop has typed its own (docs/NUMBERS.md, part 2). */
export const USUAL_PACKAGING = (grams: number): Cents => cents(grams <= 600 ? 70 : grams <= 1500 ? 100 : 120);
/** Bags in one payment, until a file says it better. */
export const USUAL_BAGS_PER_ORDER = 1.3;
/** A café pays about half of what the counter takes, until the shop has typed its own price. */
export const USUAL_WHOLESALE_SHARE = 0.5;
/** What is usual at a place comes from this many days before. */
const MIX_DAYS = 56;
/** Four weeks without a sale, and we stop to ask for a place. */
const CLOSED_AFTER_DAYS = 28;

const overlap = (a: PlainDate, b: PlainDate, from: PlainDate, until: PlainDate): number =>
  Math.max(0, daysBetween(a > from ? a : from, b < until ? b : until) + 1);

interface Mix {
  readonly beans: number;
  readonly packaging: number;
  readonly bags: number;
  readonly lb: number;
  readonly greenLb: number;
}
const NOTHING: Mix = { beans: 0, packaging: 0, bags: 0, lb: 0, greenLb: 0 };
const plus = (a: Mix, b: Mix, times = 1): Mix => ({
  beans: a.beans + b.beans * times,
  packaging: a.packaging + b.packaging * times,
  bags: a.bags + b.bags * times,
  lb: a.lb + b.lb * times,
  greenLb: a.greenLb + b.greenLb * times,
});

/** By their Monday, so that a page with sixty weeks does not read all rows sixty times. */
function byWeek<T extends { readonly on: PlainDate }>(
  rows: readonly T[],
): ReadonlyMap<PlainDate, readonly T[]> {
  const weeks = new Map<PlainDate, T[]>();
  for (const row of rows) {
    const monday = mondayOf(row.on);
    const list = weeks.get(monday);
    if (list) list.push(row);
    else weeks.set(monday, [row]);
  }
  return weeks;
}

export function openBook(facts: Facts) {
  const { today } = facts;
  const coffees = new Map(facts.coffees.map((c) => [c.id, c]));
  const lots = new Map(facts.lots.map((l) => [l.id, l]));
  const sold = byWeek(facts.sold);
  const orders = byWeek(facts.orders);
  const here = byWeek(facts.here);
  const other = byWeek(facts.other);
  /** Files with drinks in them speak for the drinks of their days. One without any says nothing about them. */
  const coveredDrinks = facts.covered.filter((c) =>
    facts.other.some((r) => r.what === "drinks_and_food" && r.on >= c.from && r.on <= c.until),
  );

  /** Rows of a stretch of days. */
  const within = <T extends { readonly on: PlainDate }>(
    weeks: ReadonlyMap<PlainDate, readonly T[]>,
    from: PlainDate,
    until: PlainDate,
  ): T[] => {
    const found: T[] = [];
    for (let monday = mondayOf(from); monday <= until; monday = addDays(monday, 7)) {
      for (const row of weeks.get(monday) ?? []) if (row.on >= from && row.on <= until) found.push(row);
    }
    return found;
  };

  // ---------------------------------------------------------------------------------------------- green coffee

  const firstWeighed = new Map<string, PlainDate>();
  const batchesOf = new Map<string, BatchFacts[]>();
  for (const b of facts.batches) {
    const first = firstWeighed.get(b.coffeeId);
    if (!first || b.on < first) firstWeighed.set(b.coffeeId, b.on);
    const list = batchesOf.get(b.coffeeId);
    if (list) list.push(b);
    else batchesOf.set(b.coffeeId, [b]);
  }
  for (const list of batchesOf.values()) list.sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));
  /**
   * What the roaster takes, as far as anybody knew in that week: what was typed, else the usual loss of the thirty
   * batches before, else the table. A week that is over keeps its number when new batches come in.
   */
  const lossAt = remember((coffeeId: string, monday: PlainDate): number => {
    const coffee = coffees.get(coffeeId);
    if (!coffee) return LOSS_OF_LEVEL_BPS.medium;
    const all = batchesOf.get(coffeeId) ?? [];
    if (coffee.lossFrom === "typed" || (coffee.lossFrom === "weighed" && all.length === 0)) {
      return coffee.lossBps;
    }
    const before = all.filter((b) => b.on < monday && !b.gotAway).slice(0, LOSS_FROM_BATCHES);
    return usualLoss(before)?.usualBps ?? LOSS_OF_LEVEL_BPS[coffee.roast ?? "medium"];
  });
  /**
   * Green that went into the roaster for a coffee after one day, up to another. From its first weighed batch on it is
   * what was weighed, and before that what its bags took. Sets are counted with the coffees in them.
   */
  const greenUsed = (coffeeId: string, after: PlainDate, until: PlainDate): number => {
    const first = firstWeighed.get(coffeeId);
    let pounds = 0;
    if (first && first <= until) {
      for (const b of facts.batches) {
        if (b.coffeeId === coffeeId && b.on > after && b.on <= until) pounds += b.greenLb;
      }
    }
    const last = first && first <= until ? addDays(first, -1) : until;
    if (last <= after) return pounds;
    for (const r of within(sold, addDays(after, 1), last)) {
      if (r.coffeeId === null || r.grams === null) continue;
      const coffee = coffees.get(r.coffeeId);
      const whole = coffee?.parts.reduce((n, p) => n + p.grams, 0) ?? 0;
      const share =
        r.coffeeId === coffeeId
          ? 1
          : whole === 0
            ? 0
            : (coffee?.parts.reduce((n, p) => n + (p.coffeeId === coffeeId ? p.grams : 0), 0) ?? 0) / whole;
      if (share > 0) pounds += greenLbFor(r.grams * r.bags * share, lossAt(coffeeId, mondayOf(r.on)));
    }
    return pounds;
  };

  /** By the books, at the end of a day: the last count, what came since, less what was used. Null: nobody knows. */
  const onHand = remember((lotId: string, on: PlainDate): number | null => {
    const lot = lots.get(lotId);
    if (!lot) return null;
    const count = [...lot.counts].filter((c) => c.on <= on).sort((a, b) => (a.on < b.on ? 1 : -1))[0];
    const came = lot.arrived.filter((a) => a.arrivedOn <= on && (!count || a.arrivedOn > count.on));
    // A price alone says nothing about how much is there.
    if (!count && came.every((a) => a.pounds === 0)) return null;
    const first = came.reduce((d, a) => (a.arrivedOn < d ? a.arrivedOn : d), on);
    const since = count?.on ?? addDays(first, -1);
    const used = facts.coffees.reduce((n, c) => {
      const share = c.madeOf.find((m) => m.lotId === lotId)?.shareBps ?? 0;
      return share === 0 ? n : n + (greenUsed(c.id, since, on) * share) / 10_000;
    }, 0);
    return Math.max(0, (count?.pounds ?? 0) + came.reduce((n, a) => n + a.pounds, 0) - used);
  });

  /** What a pound cost that went into the roaster on that day: first in, first out. */
  const greenPrice = remember((lotId: string, on: PlainDate): Cents | null => {
    const lot = lots.get(lotId);
    if (!lot || lot.arrived.length === 0) return null;
    const before = lot.arrived.filter((a) => a.arrivedOn <= on);
    // Before the first invoice we know of, that one stands for the ones before it.
    if (before.length === 0) {
      return lot.arrived.reduce((a, b) => (b.arrivedOn < a.arrivedOn ? b : a)).centsPerLb;
    }
    return greenPriceNow(before, before.length === 1 ? null : onHand(lotId, on));
  });

  /** A pound of green for this coffee, by what is in it. Null: a price is missing. */
  const greenPerLb = remember((coffeeId: string, monday: PlainDate): number | null => {
    const parts = coffees.get(coffeeId)?.madeOf ?? [];
    const whole = parts.reduce((n, p) => n + p.shareBps, 0);
    if (whole === 0) return null;
    let sum = 0;
    for (const p of parts) {
      const price = greenPrice(p.lotId, monday);
      if (price === null) return null;
      sum += price * p.shareBps;
    }
    return sum / whole;
  });

  /** Beans for so many grams of a coffee, or of a set. */
  const beansIn = (
    coffeeId: string,
    grams: number,
    on: PlainDate,
  ): { cents: number; greenLb: number } | null => {
    const coffee = coffees.get(coffeeId);
    if (!coffee) return null;
    if (coffee.parts.length > 0) {
      const whole = coffee.parts.reduce((n, p) => n + p.grams, 0);
      let sum = { cents: 0, greenLb: 0 };
      for (const p of coffee.parts) {
        const part = p.coffeeId === coffeeId ? null : beansIn(p.coffeeId, (grams * p.grams) / whole, on);
        if (!part) return null;
        sum = { cents: sum.cents + part.cents, greenLb: sum.greenLb + part.greenLb };
      }
      return sum;
    }
    const perLb = greenPerLb(coffeeId, mondayOf(on));
    if (perLb === null) return null;
    const greenLb = greenLbFor(grams, lossAt(coffeeId, mondayOf(on)));
    return { cents: greenLb * perLb, greenLb };
  };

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

  // ---------------------------------------------------------------------------------------------- one place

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

  const typedIn = (place: OwnPlace | null, what: SoldWhat, from: PlainDate, until: PlainDate) => {
    let amount = 0;
    let bags: number | null = null;
    let any = false;
    for (const t of facts.typed) {
      if (t.what !== what || (place !== null && t.place !== place)) continue;
      const days = overlap(t.from, t.until, from, until);
      if (days === 0) continue;
      const share = days / (daysBetween(t.from, t.until) + 1);
      any ||= t.cents > 0;
      amount += t.cents * share;
      if (t.bags !== null) bags = (bags ?? 0) + t.bags * share;
    }
    return { amount, bags, any };
  };

  /** Days on which nobody told us what a place sold. */
  const gaps = (place: OwnPlace, what: SoldWhat, from: PlainDate, until: PlainDate): PlainDate[] => {
    const ranges = [
      ...(what === "goods" ? [] : what === "coffee" ? facts.covered : coveredDrinks).filter(
        (c) => c.place === place,
      ),
      ...facts.typed.filter((t) => t.place === place && t.what === what),
    ];
    const last = until < today ? until : addDays(today, -1);
    const days: PlainDate[] = [];
    for (let d = from; d <= last; d = addDays(d, 1)) {
      if (!ranges.some((r) => r.from <= d && r.until >= d)) days.push(d);
    }
    return days;
  };

  const everSoldAt = new Map<SalesPlace, boolean>(
    PLACES.map((p) => [
      p,
      facts.sold.some((r) => r.place === p && r.cents !== 0) ||
        facts.typed.some((t) => t.place === p && t.what === "coffee" && t.cents > 0),
    ]),
  );
  /** Every café of theirs orders here, so there is nothing to ask about. */
  const allCafesAreHere =
    facts.sold.some((r) => r.fromHere) &&
    !facts.sold.some((r) => r.place === "wholesale" && !r.fromHere) &&
    ![...facts.typed, ...facts.covered].some((t) => t.place === "wholesale");
  /** Nothing for four weeks, and they told us so: that place is closed. */
  const isClosed = (place: OwnPlace, from: PlainDate): boolean => {
    const since = addDays(from, -CLOSED_AFTER_DAYS);
    return (
      gaps(place, "coffee", since, addDays(from, -1)).length === 0 &&
      !typedIn(place, "coffee", since, addDays(from, -1)).any &&
      !within(sold, since, addDays(from, -1)).some((r) => r.place === place && r.cents !== 0 && !r.fromHere)
    );
  };

  const placeIn = (
    place: SalesPlace,
    from: PlainDate,
    until: PlainDate,
  ): PlaceNumbers & { readonly mix: Mix } => {
    const rows = within(sold, from, until).filter((r) => r.place === place);
    let sales = rows.reduce((n, r) => n + r.cents, 0);
    let mix = NOTHING;
    for (const row of rows) {
      const one = mixOf(row);
      if (one) mix = plus(mix, one);
      // A coffee we do not know, or one without a price of green, takes what is usual at this place.
      else if (row.cents > 0) mix = plus(mix, perDollar(place, until), row.cents);
    }

    if (place === "eightblocks") {
      const money = within(here, from, until);
      const back = money.reduce((n, r) => n + r.refunded, 0);
      return done(place, "live", sales - back, mix, {
        newBags: rows.reduce((n, r) => n + (r.isNewBag ? r.bags : 0), 0),
        orders: money.reduce((n, r) => n + r.orders, 0),
        fees: money.reduce((n, r) => n + r.fees, 0),
        postage: money.reduce((n, r) => n + r.postage, 0),
      });
    }

    const typed = typedIn(place, "coffee", from, until);
    let count = 0;
    let mailed = 0;
    let free = 0;
    for (const r of within(orders, from, until)) {
      if (r.place !== place) continue;
      count += r.orders;
      mailed += r.mailed;
      free += r.freePostage;
    }
    if (typed.amount > 0) {
      const guess = plus(NOTHING, perDollar(place, until), typed.amount);
      const bags = typed.bags ?? guess.bags;
      mix = plus(mix, guess.bags > 0 && typed.bags !== null ? scaled(guess, bags) : guess);
      const more = bags / bagsPerOrder(place, until);
      const share = mailedShare("", until);
      count += more;
      mailed += more * share.mailed;
      free += more * share.free;
      sales += typed.amount;
    }
    const rate = place === "wholesale" ? null : facts.rates[place];
    const web = place === "website" ? facts.rates.website : null;
    const how: How =
      place === "wholesale" && allCafesAreHere
        ? "live"
        : gaps(place, "coffee", from, until).length > 0 && !isClosed(place, from)
          ? "missing"
          : typed.any
            ? "typed"
            : "file";
    const taken =
      place === "wholesale" ? (facts.businessFees ?? []).filter((f) => f.on >= from && f.on <= until) : [];
    return done(place, how, sales, mix, {
      orders: count,
      fees: rate
        ? (Math.max(0, sales) * rate.rateBps) / 10_000 + count * rate.fixed
        : taken.reduce((n, f) => n + f.cents, 0),
      postage: web ? mailed * web.box + free * web.freePostage : 0,
    });
  };

  const done = (
    place: SalesPlace,
    how: How,
    sales: number,
    mix: Mix,
    o: {
      readonly orders: number;
      readonly fees: number;
      readonly postage: number;
      readonly newBags?: number;
    },
  ) => {
    const whole = {
      sales: cents(Math.round(sales)),
      beans: cents(Math.round(mix.beans)),
      packaging: cents(Math.round(mix.packaging)),
      fees: cents(Math.round(o.fees)),
      postage: cents(Math.round(o.postage)),
    };
    return {
      place,
      how,
      ...whole,
      bags: Math.round(mix.bags - (o.newBags ?? 0)),
      orders: Math.round(o.orders),
      left: cents(whole.sales - whole.beans - whole.packaging - whole.fees - whole.postage),
      mix,
    };
  };

  // ---------------------------------------------------------------------------------------------- a stretch of days

  /** A week or a month. Older rows know only those two, so other stretches have to begin and end with one of them. */
  const numbers = remember((from: string, until: PlainDate): PeriodNumbers => {
    const start = from as PlainDate;
    const places = PLACES.filter((p) => everSoldAt.get(p)).map((p) => placeIn(p, start, until));
    const rows = within(sold, start, until);

    const ofCoffee = new Map<string, { sales: number; left: number; mix: Mix }>();
    for (const row of rows) {
      const mix = mixOf(row);
      if (!mix || row.coffeeId === null) continue;
      const at = places.find((p) => p.place === row.place);
      const share = at && at.sales > 0 ? row.cents / at.sales : 0;
      const before = ofCoffee.get(row.coffeeId) ?? { sales: 0, left: 0, mix: NOTHING };
      ofCoffee.set(row.coffeeId, {
        sales: before.sales + row.cents,
        left:
          before.left +
          row.cents -
          mix.beans -
          mix.packaging -
          ((at?.fees ?? 0) + (at?.postage ?? 0)) * share,
        mix: plus(before.mix, mix),
      });
    }

    let notSold = 0;
    for (const row of facts.notSold) {
      if (row.on < start || row.on > until) continue;
      const grams = row.pounds * GRAMS_PER_LB;
      const known = row.coffeeId === null ? null : beansIn(row.coffeeId, grams, row.on);
      const each = oneOfEach("", mondayOf(row.on)).mix;
      const usual = each.lb > 0 ? (each.beans / each.lb) * row.pounds : 0;
      notSold += (known?.cents ?? usual) + (grams / 340.194) * packagingOf(row.coffeeId, 340.194);
    }

    const drinksSales =
      typedIn(null, "drinks_and_food", start, until).amount +
      within(other, start, until).reduce((n, r) => n + (r.what === "drinks_and_food" ? r.cents : 0), 0);
    const drinksLeft = facts.drinks.sells ? (drinksSales * (10_000 - facts.drinks.costBps)) / 10_000 : 0;

    const { shop, oneOffs } = costsOf(start, daysBetween(start, until) + 1, facts.regular, facts.payments);
    const sum = (pick: (p: PlaceNumbers) => number) => cents(places.reduce((n, p) => n + pick(p), 0));
    const parts = {
      beans: sum((p) => p.beans),
      packaging: sum((p) => p.packaging),
      fees: sum((p) => p.fees),
      postage: sum((p) => p.postage),
      notSold: cents(Math.round(notSold)),
    };
    const drinks = { sales: cents(Math.round(drinksSales)), left: cents(Math.round(drinksLeft)) };
    const result = keptFor({
      ...parts,
      sales: places.map((p) => ({ channel: p.place, cents: p.sales })),
      drinksLeft: drinks.left,
      shopCosts: shop,
      oneOffs,
    });
    const drinksMissing =
      facts.drinks.sells &&
      gaps("counter", "drinks_and_food", start, until).length > 0 &&
      facts.typed.some((t) => t.what === "drinks_and_food" && t.cents > 0);
    return {
      from: start,
      until,
      places: places.map(({ mix: _, ...p }) => p),
      coffees: [...ofCoffee].map(([coffeeId, c]) => ({
        coffeeId,
        sales: cents(Math.round(c.sales)),
        left: cents(Math.round(c.left)),
        bags: c.mix.bags,
        roastedLb: c.mix.lb,
        greenLb: c.mix.greenLb,
      })),
      ...parts,
      ...result,
      drinks,
      shop,
      oneOffs,
      greenLb: places.reduce((n, p) => n + p.mix.greenLb, 0),
      roastedLb: places.reduce((n, p) => n + p.mix.lb, 0),
      retailBags: places.reduce((n, p) => n + (p.place === "wholesale" ? 0 : p.bags), 0),
      wholesaleBags: places.find((p) => p.place === "wholesale")?.bags ?? 0,
      missing: [
        ...places.flatMap((p) => (p.how === "missing" && p.place !== "eightblocks" ? [p.place] : [])),
        ...(drinksMissing ? (["drinks"] as const) : []),
      ],
      about: places.some((p) => p.how === "typed"),
    };
  });

  const week = (monday: PlainDate): PeriodNumbers => numbers(monday, addDays(monday, 6));
  const month = (key: string): PeriodNumbers => numbers(firstOfMonth(key), lastOfMonth(key));

  /** The last week that is over. */
  const lastWeek = addDays(mondayOf(today), -7);

  const hasOwnNumbers = OWN_PLACES.some((p) => everSoldAt.get(p));
  /**
   * The first day of which we know anything. What was sold on Eight Blocks before they told us about their counter does
   * not count: those weeks would look as if nothing had paid the rent. And a new store that we read from January on begins with its first sale in
   * March, not with weeks in which it kept $0.
   */
  const first = (days: readonly PlainDate[]) =>
    days.reduce<PlainDate | null>((a, d) => (a === null || d < a ? d : a), null);
  const firstDay =
    first([
      ...facts.sold.flatMap((r) => (r.place === "eightblocks" && hasOwnNumbers ? [] : [r.on])),
      ...facts.typed.map((t) => t.from),
    ]) ?? first(facts.covered.map((c) => c.from));
  const firstWeek = firstDay === null ? null : mondayOf(firstDay);

  /** So many weeks up to this one, the oldest first. None from before the shop told us anything. */
  const weeks = (count: number, last: PlainDate = lastWeek): PeriodNumbers[] => {
    if (firstWeek === null) return [];
    return Array.from({ length: count }, (_, i) => addDays(last, -7 * (count - 1 - i)))
      .filter((monday) => monday >= firstWeek)
      .map(week);
  };
  /** The newest complete ones, for an average. Looks back twice as far at most, or it would compare seasons. */
  const completeWeeks = (count: number, last: PlainDate = lastWeek): PeriodNumbers[] =>
    weeks(count * 2, last)
      .filter((w) => w.missing.length === 0)
      .slice(-count);

  /** What the bags of a week left, day by day. Null: a place gave only one number for the week. */
  const leftByDay = (monday: PlainDate): Cents[] | null => {
    if (monday < facts.dailyFrom) return null;
    const all = week(monday);
    if (all.places.some((p) => p.how === "typed" || p.how === "missing")) return null;
    return Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i);
      return cents(PLACES.reduce((n, p) => n + (everSoldAt.get(p) ? placeIn(p, day, day).left : 0), 0));
    });
  };

  /** What the counter and the website took on one day. Null: we only know the week. */
  const salesOn = (day: PlainDate): number | null => {
    if (day < facts.dailyFrom) return null;
    if (facts.typed.some((t) => t.what === "coffee" && t.cents > 0 && t.from <= day && t.until >= day))
      return null;
    return (sold.get(mondayOf(day)) ?? []).reduce(
      (n, r) => n + (r.on === day && (r.place === "counter" || r.place === "website") ? r.cents : 0),
      0,
    );
  };

  /**
   * One bag of a coffee at a place, part by part (Web 15.5, 15.6), or a set of these coffees that is not saved yet.
   * Null: no price of green, or no such size.
   */
  const bagAt = (
    of: string | readonly { readonly coffeeId: string; readonly grams: number }[],
    o: {
      readonly place: SalesPlace;
      readonly grams?: number;
      readonly price?: Cents;
      readonly commissionBps?: number;
      readonly card?: { readonly rateBps: number; readonly fixed: Cents };
      readonly on?: PlainDate;
    },
  ): BagResult | null => {
    const coffee = typeof of === "string" ? coffees.get(of) : undefined;
    const smallest = [...(coffee?.sizes ?? [])].sort((a, b) => a.grams - b.grams)[0];
    const size = o.grams ? coffee?.sizes.find((s) => s.grams === o.grams) : smallest;
    const grams = o.grams ?? size?.grams ?? 0;
    const price = o.price ?? size?.price;
    const parts = typeof of === "string" ? [{ coffeeId: of, grams }] : of;
    if (!price || price <= 0 || parts.length === 0 || parts.some((p) => p.grams <= 0)) return null;
    const on = o.on ?? today;
    let beans = 0;
    for (const p of parts) {
      const one = beansIn(p.coffeeId, p.grams, on);
      if (!one) return null;
      beans += one.cents;
    }
    const until = lastWeek > on ? on : addDays(lastWeek, 6);
    const card =
      o.card ?? (o.place === "wholesale" ? null : o.place === "eightblocks" ? null : facts.rates[o.place]);
    const per = Math.max(1, bagsPerOrder(o.place, until));
    const web = facts.rates.website;
    const share = mailedShare("", until);
    return leftOf({
      priceCents: price,
      beansCents: cents(Math.round(beans)),
      packagingCents: cents(parts.reduce((n, p) => n + packagingOf(p.coffeeId, p.grams), 0)),
      cardRateBps: card?.rateBps ?? 0,
      cardFixedCents: cents(Math.round((card?.fixed ?? 0) / per)),
      commissionBps: o.commissionBps ?? 0,
      postageCents:
        o.place === "website"
          ? cents(Math.round((share.mailed * web.box + share.free * web.freePostage) / per))
          : cents(0),
    });
  };

  return {
    facts,
    today,
    lastWeek,
    firstWeek,
    /** They told us about at least one of their own places. */
    hasOwnNumbers,
    coffee: (id: string): CoffeeFacts | null => coffees.get(id) ?? null,
    lot: (id: string): LotFacts | null => lots.get(id) ?? null,
    sellsAt: (place: SalesPlace): boolean => everSoldAt.get(place) ?? false,
    greenPrice,
    greenPerLb,
    lossAt,
    onHand,
    greenUsed,
    beansIn,
    packagingOf,
    bagsPerOrder,
    mailedShare,
    gaps,
    /** What files say about drinks or mugs in these days. Null: nothing. */
    otherFromFiles: (what: Exclude<SoldWhat, "coffee">, from: PlainDate, until: PlainDate): Cents | null => {
      const rows = within(other, from, until).filter((r) => r.what === what);
      return rows.length === 0 ? null : cents(rows.reduce((n, r) => n + r.cents, 0));
    },
    /** Drinks, food, mugs and filters of a month, typed or from a file. They are taxed at another rate. */
    otherIn: (key: string): { readonly drinks: Cents; readonly goods: Cents } => {
      const [from, until] = [firstOfMonth(key), lastOfMonth(key)];
      const of = (what: "drinks_and_food" | "goods") =>
        cents(
          Math.round(
            typedIn(null, what, from, until).amount +
              within(other, from, until).reduce((n, r) => n + (r.what === what ? r.cents : 0), 0),
          ),
        );
      return { drinks: of("drinks_and_food"), goods: of("goods") };
    },
    numbers,
    week,
    month,
    weeks,
    completeWeeks,
    leftByDay,
    salesOn,
    bagAt,
    monthsWithNumbers: (): string[] => {
      if (firstDay === null) return [];
      const months: string[] = [];
      for (let d = firstOfMonth(monthOf(firstDay)); d <= today; d = addDays(lastOfMonth(monthOf(d)), 1)) {
        months.push(monthOf(d));
      }
      return months;
    },
  };
}
export type Book = ReturnType<typeof openBook>;

const scaled = (mix: Mix, bags: number): Mix => ({ ...plus(NOTHING, mix, bags / mix.bags), bags });

/** The same question again gives the same answer, without working it out again. */
function remember<A extends string, T>(work: (a: A, on: PlainDate) => T): (a: A, on: PlainDate) => T {
  const known = new Map<string, T>();
  return (a, on) => {
    const key = `${a}|${on}`;
    const found = known.get(key);
    if (found !== undefined || known.has(key)) return found as T;
    const answer = work(a, on);
    known.set(key, answer);
    return answer;
  };
}

/** The average of a list, rounded to whole cents. Zero for an empty one. */
export const averageOf = <T>(list: readonly T[], pick: (x: T) => number): Cents =>
  cents(list.length === 0 ? 0 : Math.round(list.reduce((n, x) => n + pick(x), 0) / list.length));
