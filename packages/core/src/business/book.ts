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
import { type BagResult, GRAMS_PER_LB, leftOf } from "./bag";
import { byWeek, remember, within } from "./by-week";
import { costsOf } from "./costs";
import {
  type CoffeeFacts,
  type Facts,
  type LotFacts,
  OWN_PLACES,
  type OwnPlace,
  PLACES,
  type SalesPlace,
  type SoldWhat,
} from "./facts";
import { openGreenBook } from "./green-book";
import { keptFor } from "./kept";
import { type Mix, NOTHING, openMixes, plus, scaled } from "./usual-mix";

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

/** Four weeks without a sale, and we stop to ask for a place. */
const CLOSED_AFTER_DAYS = 28;

const overlap = (a: PlainDate, b: PlainDate, from: PlainDate, until: PlainDate): number =>
  Math.max(0, daysBetween(a > from ? a : from, b < until ? b : until) + 1);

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

  const { lossAt, greenUsed, onHand, greenPrice, greenPerLb, beansIn } = openGreenBook(facts, coffees, sold);
  const { packagingOf, mixOf, oneOfEach, perDollar, bagsPerOrder, mailedShare } = openMixes(facts, {
    coffees,
    sold,
    orders,
    here,
    beansIn,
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

  /** Days without a number at a place that has one otherwise: not where all of it is sold here, and not since it closed. */
  const unknownDays = (place: OwnPlace, from: PlainDate, until: PlainDate): PlainDate[] => {
    if (!everSoldAt.get(place) || (place === "wholesale" && allCafesAreHere)) return [];
    const days = gaps(place, "coffee", from, until);
    const closed = new Set([...new Set(days.map(mondayOf))].filter((monday) => isClosed(place, monday)));
    return days.filter((d) => !closed.has(mondayOf(d)));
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
    unknownDays,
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

/** The average of a list, rounded to whole cents. Zero for an empty one. */
export const averageOf = <T>(list: readonly T[], pick: (x: T) => number): Cents =>
  cents(list.length === 0 ? 0 : Math.round(list.reduce((n, x) => n + pick(x), 0) / list.length));
