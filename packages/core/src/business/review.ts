import { type Cents, cents, dollarsThatAddUp } from "../shared/money";
import { addDays, type PlainDate } from "../shared/plain-date";
import { averageOf, type Book, type PeriodNumbers } from "./book";
import { PLACES, type SalesPlace } from "./facts";
import { bagsToBreakEven } from "./kept";

// What the Monday review says about one week (Web 15.1, 15.12). Whole dollars on a page always add up.

const whole = (amount: Cents): number => Math.round(amount / 100);

/** Where a difference between two weeks comes from. */
export type ChangeOf = SalesPlace | "drinks" | "not_sold" | "shop" | "one_offs";
export interface Change {
  readonly what: ChangeOf;
  /** Whole dollars. Positive: more was kept. */
  readonly dollars: number;
}

/** Why more or less was kept than the week before: by place, then by what the shop itself cost. */
export function whatChanged(now: PeriodNumbers, before: PeriodNumbers): Change[] {
  const left = (p: PeriodNumbers, place: SalesPlace) => p.places.find((x) => x.place === place)?.left ?? 0;
  const places = PLACES.filter((p) => [now, before].some((w) => w.places.some((x) => x.place === p)));
  const parts: { what: ChangeOf; cents: Cents }[] = [
    ...places.map((p) => ({ what: p, cents: cents(left(now, p) - left(before, p)) })),
    ...(
      [
        ["drinks", now.drinks.left - before.drinks.left],
        ["not_sold", before.notSold - now.notSold],
        ["shop", before.shop - now.shop],
        ["one_offs", before.oneOffs - now.oneOffs],
      ] as const
    ).flatMap(([what, amount]) => (Math.abs(amount) < 50 ? [] : [{ what, cents: cents(amount) }])),
  ];
  const shown = dollarsThatAddUp(
    parts.map((p) => p.cents),
    whole(now.kept) - whole(before.kept),
  );
  return parts
    .map((p, i) => ({ what: p.what, dollars: shown[i] ?? 0 }))
    .sort((a, b) => b.dollars - a.dollars);
}

export type WentTo =
  "sales" | "drinks" | "beans" | "packaging" | "fees" | "postage" | "not_sold" | "shop" | "one_offs" | "kept";
export interface Went {
  readonly what: WentTo;
  /** Whole dollars, never below zero, except for what was kept. */
  readonly dollars: number;
}

/** From what came in down to what stayed. The parts give the total that stands on the page. */
export function whereItWent(p: PeriodNumbers): Went[] {
  const out: { what: WentTo; cents: Cents }[] = [
    { what: "beans", cents: p.beans },
    { what: "packaging", cents: p.packaging },
    { what: "fees", cents: p.fees },
    { what: "postage", cents: p.postage },
    ...(p.notSold > 0 ? [{ what: "not_sold" as const, cents: p.notSold }] : []),
    { what: "shop", cents: p.shop },
    ...(p.oneOffs !== 0 ? [{ what: "one_offs" as const, cents: p.oneOffs }] : []),
  ];
  const drinks = p.drinks.left > 0 ? whole(p.drinks.left) : 0;
  // What the shop and a repair cost stands alone on other pages, so it keeps its own rounding.
  const alone = out.flatMap((o, i) => (o.what === "shop" || o.what === "one_offs" ? [i] : []));
  const shown = dollarsThatAddUp(
    out.map((o) => o.cents),
    whole(p.sales) + drinks - whole(p.kept),
    alone,
  );
  return [
    { what: "sales", dollars: whole(p.sales) },
    ...(drinks > 0 ? [{ what: "drinks" as const, dollars: drinks }] : []),
    ...out.map((o, i) => ({ what: o.what, dollars: shown[i] ?? 0 })),
    { what: "kept", dollars: whole(p.kept) },
  ];
}

export interface PaidForShop {
  /** What the bags left, added up from Monday on. */
  readonly upTo: readonly Cents[];
  /** The shop and what was paid once in this week. */
  readonly need: Cents;
  /** 0 is Monday. Null: this week did not pay for the shop. */
  readonly day: number | null;
}
/** The day on which the week had paid for the shop. Null without days: one number for a week says nothing about them. */
export function paidForShop(book: Book, monday: PlainDate): PaidForShop | null {
  const days = book.leftByDay(monday);
  if (!days) return null;
  let sum = 0;
  const upTo = days.map((d) => {
    sum += d;
    return cents(sum);
  });
  const w = book.week(monday);
  const need = cents(w.shop + w.oneOffs - w.drinks.left);
  const day = upTo.findIndex((v) => v >= need);
  return { upTo, need, day: day < 0 ? null : day };
}

/** The same week a year ago, and the best one so far. Only complete weeks. */
export function otherWeeks(
  book: Book,
  monday: PlainDate,
): {
  readonly yearBefore: PeriodNumbers | null;
  readonly best: PeriodNumbers | null;
  readonly average: Cents | null;
} {
  const all = book.weeks(120, monday).filter((w) => w.missing.length === 0);
  const before = addDays(monday, -364);
  const last = book.completeWeeks(8, monday);
  return {
    yearBefore: all.find((w) => w.from === before) ?? null,
    best: all.length < 2 ? null : all.reduce((a, w) => (w.kept > a.kept ? w : a)),
    // One week is no average.
    average: last.length < 2 ? null : averageOf(last, (w) => w.kept),
  };
}

export interface Usual {
  readonly weeks: number;
  readonly kept: Cents;
  readonly sales: Cents;
  readonly shop: Cents;
  /** Counter, website and Eight Blocks. */
  readonly bags: number;
  /** What an average bag of them leaves. */
  readonly leftPerBag: Cents;
  readonly wholesaleBags: number;
  readonly wholesaleLeft: Cents;
  /** Bags a week that pay for the shop, next to wholesale. Null: a bag leaves nothing. */
  readonly bagsForShop: number | null;
}
/** What is usual here: the average of the last eight complete weeks. Null before the first one. */
export function usualWeek(book: Book, last: PlainDate = book.lastWeek): Usual | null {
  const weeks = book.completeWeeks(8, last);
  if (weeks.length === 0) return null;
  const retail = (w: PeriodNumbers) =>
    w.places.reduce((n, p) => n + (p.place === "wholesale" ? 0 : p.left), 0);
  const bags = weeks.reduce((n, w) => n + w.retailBags, 0);
  const leftPerBag = cents(bags === 0 ? 0 : Math.round(weeks.reduce((n, w) => n + retail(w), 0) / bags));
  const wholesaleLeft = averageOf(weeks, (w) => w.places.find((p) => p.place === "wholesale")?.left ?? 0);
  // Rent and wages of today, not of eight weeks ago. Drinks help to carry them.
  const now = book.week(last);
  const shop = now.shop;
  const drinks = averageOf(weeks, (w) => w.drinks.left);
  return {
    weeks: weeks.length,
    kept: averageOf(weeks, (w) => w.kept),
    sales: averageOf(weeks, (w) => w.sales),
    shop,
    bags: Math.round(bags / weeks.length),
    leftPerBag,
    wholesaleBags: Math.round(weeks.reduce((n, w) => n + w.wholesaleBags, 0) / weeks.length),
    wholesaleLeft,
    bagsForShop: bagsToBreakEven(cents(Math.max(0, shop - wholesaleLeft - drinks)), leftPerBag),
  };
}

/** What a guess can move, in parts of the whole (docs/NUMBERS.md, "How exact is this?"). */
const LOSS_OFF_BPS = 200;
const MIX_OFF = 0.1;
const SHOP_OFF = 0.05;

export type Guess = "loss" | "mix" | "shop";
/** "Within 10%": how far the kept of a week can be off, and which guesses are still in it (Web 18.5). */
export function howExact(
  book: Book,
  p: PeriodNumbers,
  o: { readonly hasBills: boolean },
): { readonly withinPercent: number; readonly guesses: readonly Guess[] } {
  const guessed = book.facts.coffees.some((c) => c.onSale && c.lossFrom === "usual");
  const typed = p.places.filter((x) => x.how === "typed");
  const off = {
    loss: guessed ? (p.beans * LOSS_OFF_BPS) / 10_000 / 0.85 : 0,
    mix: typed.reduce((n, x) => n + (x.beans + x.packaging) * MIX_OFF, 0),
    shop: o.hasBills ? 0 : p.shop * SHOP_OFF,
  };
  const share = (off.loss + off.mix + off.shop) / Math.max(1, Math.abs(p.kept));
  return {
    withinPercent: Math.min(50, Math.max(5, Math.ceil((share * 100) / 5) * 5)),
    guesses: (Object.keys(off) as Guess[]).filter((k) => off[k] > 0),
  };
}
