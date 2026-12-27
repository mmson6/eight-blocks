import { GRAMS_PER_LB } from "../../business/bag";
import { averageOf, type MissingPlace, type PeriodNumbers } from "../../business/book";
import { TREATMENT } from "../../business/costs";
import { OWN_PLACES, PLACES } from "../../business/facts";
import { priceChange } from "../../business/kept";
import { COMES_BACK_WEEKS } from "../../business/people";
import {
  howExact,
  otherWeeks,
  paidForShop,
  usualWeek,
  whatChanged,
  whereItWent,
} from "../../business/review";
import { putAside } from "../../business/tax";
import { bagTitle, goalTitle, monthTitle, peopleTitle, salesTitle, weekTitle } from "../../business/titles";
import { type WhatIfBase, whatIf } from "../../business/what-if";
import { type Cents, cents, dollarsThatAddUp } from "../../shared/money";
import {
  addDays,
  addMonths,
  daysBetween,
  firstOfMonth,
  lastOfMonth,
  mondayOf,
  monthOf,
  type PlainDate,
} from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import type { Desk, FarBack } from "./desk";
import { hasBills, type NumbersDeps, type NumbersFor, type OpenNumbers, openNumbers } from "./open";
import { namedStep } from "./steps-named";

// "Every Monday: the week" and the pages behind it (Web 15.1 to 15.12). Each function gives one page all it says.

/** Runs one page as the person who asks. */
export const lookWith =
  ({ unit, clock }: NumbersDeps) =>
  <T>(f: NumbersFor, page: (at: OpenNumbers) => Promise<T> | T, far?: FarBack): Promise<T> =>
    unit.look(f.who, async (tx) => page(await openNumbers(tx, f.shopId, clock.now(), far)));

const whole = (amount: Cents): number => Math.round(amount / 100);
const sinceOf = (desk: Desk, w: PeriodNumbers) => desk.notes.filter((n) => n.on >= w.from && n.on <= w.until);
const noteOf = (n: Desk["notes"][number]) => ({
  id: n.id,
  on: n.on,
  about: n.about,
  body: n.body,
  everyYear: n.everyYear,
});

/** The last day of which a place has a number. */
function lastDayOf(at: OpenNumbers, place: MissingPlace): PlainDate | null {
  const { facts } = at.book;
  const days =
    place === "drinks"
      ? facts.typed.filter((t) => t.what === "drinks_and_food").map((t) => t.until)
      : [
          ...facts.covered.filter((c) => c.place === place).map((c) => c.until),
          ...facts.typed.filter((t) => t.place === place && t.what === "coffee").map((t) => t.until),
        ];
  return days.reduce<PlainDate | null>((a, d) => (a === null || d > a ? d : a), null);
}

/** Everything the Monday review says about one week. Kept as it is when the review is written (`weekly_review`). */
export async function weekPage(at: OpenNumbers, monday: PlainDate | null = null) {
  const { book, desk, today, shop } = at;
  const { lastWeek, firstWeek } = book;
  if (firstWeek === null || firstWeek > lastWeek) return null;
  const from = monday === null ? lastWeek : mondayOf(monday);
  if (from > lastWeek || from < firstWeek) throw new NotFound("week");
  const w = book.week(from);
  const before = from > firstWeek ? book.week(addDays(from, -7)) : null;
  const isLast = from === lastWeek;
  const complete = w.missing.length === 0;
  const { yearBefore, best, average } = otherWeeks(book, from);
  const bars = book.weeks(13, from);
  // What was paid once in this week and counts in it: a repair, a market stand.
  const oneOffs = desk.expenses.filter(
    (e) =>
      e.regularId === null &&
      e.lastsYears === null &&
      e.paidOn >= w.from &&
      e.paidOn <= w.until &&
      TREATMENT[e.category] === "week",
  );
  const usual = usualWeek(book, from);
  const paid = complete ? paidForShop(book, from) : null;
  const steps = isLast ? (await at.three()).map((s) => namedStep(at, s)) : [];
  const answered = isLast
    ? (await at.steps())
        .filter((s) => desk.steps.some((a) => a.kind === s.kind && a.about === s.about && a.on === today))
        .map((s) => namedStep(at, s))
    : [];
  const open = shop.openDays.length || 5;
  const missingBags =
    w.kept < 0 && usual && usual.leftPerBag > 0 ? Math.ceil(-w.kept / usual.leftPerBag) : null;
  const review = (await at.tx.numbers.reviews(shop.id)).find((r) => r.week === from) ?? null;
  return {
    from: w.from,
    until: w.until,
    isLast,
    older: from > firstWeek ? addDays(from, -7) : null,
    newer: isLast ? null : addDays(from, 7),
    title: weekTitle(w.kept, { complete, isLast }),
    /** Under four weeks nobody knows yet what is usual. */
    weeksSoFar: Math.round(daysBetween(firstWeek, lastWeek) / 7) + 1,
    kept: w.kept,
    keptBps: w.keptBps,
    sales: w.sales,
    complete,
    about: w.about,
    missing: w.missing.map((place) => ({ place, lastDay: lastDayOf(at, place) })),
    bars: bars.map((x) => ({
      from: x.from,
      until: x.until,
      sales: x.sales,
      kept: x.kept,
      keptBps: x.keptBps,
      complete: x.missing.length === 0,
    })),
    average,
    changed:
      before && complete && before.missing.length === 0
        ? { dollars: whole(w.kept) - whole(before.kept), parts: whatChanged(w, before) }
        : null,
    notes: sinceOf(desk, w).map(noteOf),
    steps,
    /** Answered today: one can still take it back. */
    answered,
    went: whereItWent(w),
    bags: w.retailBags,
    wholesaleBags: w.wholesaleBags,
    greenLb: Math.round(w.greenLb),
    drinksSales: w.drinks.sales,
    drinksCostBps: desk.setting.drinksCostBps,
    oneOffs: oneOffs.map((e) => ({ paidTo: e.paidTo, note: e.note, category: e.category, cents: e.amount })),
    paid,
    yearBefore: yearBefore?.kept ?? null,
    best: best ? { from: best.from, until: best.until, kept: best.kept } : null,
    goal: desk.goal ? { cents: desk.goal.amount, by: desk.goal.by } : null,
    /** Only for a week that cost money. */
    loss:
      w.kept < 0 && complete
        ? {
            movedRoast: shop.movedRoasts.some((r) => r.from >= w.from && r.from <= w.until && r.to > w.until),
            moreBags: missingBags,
            leftPerBag: usual?.leftPerBag ?? null,
            moreADay: missingBags === null ? null : Math.ceil(missingBags / open),
          }
        : null,
    aside: desk.setting.incomeTaxBps === null ? null : putAside(w.kept, desk.setting.incomeTaxBps),
    /** What the review said when it was written, if a number came in later. */
    saidBefore:
      review && Math.abs(whole(review.kept) - whole(w.kept)) >= 1
        ? { kept: review.kept, at: review.preparedAt.toISOString() }
        : null,
  };
}
export type WeekPage = NonNullable<Awaited<ReturnType<typeof weekPage>>>;

/** Line by line: where each number of a week comes from (Web 15.9). */
export function howPage(at: OpenNumbers, monday: PlainDate | null = null) {
  const { book, desk, shop } = at;
  const from = monday === null ? book.lastWeek : mondayOf(monday);
  if (book.firstWeek === null || from < book.firstWeek || from > book.lastWeek) throw new NotFound("week");
  const w = book.week(from);
  const { facts } = book;
  const upTo = (place: "website" | "counter" | "wholesale") => {
    const file = desk.files.find((f) => f.kind === "sales" && f.place === place);
    const typed = desk.typed.find((t) => t.place === place && t.what === "coffee" && t.from <= w.until);
    return typed && (!file || typed.on > file.on) ? typed.on : (file?.on ?? typed?.on ?? null);
  };
  const last = monthOf(addMonths(at.today, -1));
  const month = lastOfMonth(last) >= (book.firstWeek ?? at.today) ? book.month(last) : null;
  const boughtLb = desk.bought
    .filter((b) => b.arrivedOn !== null && monthOf(b.arrivedOn) === last)
    .reduce((n, b) => n + b.pounds, 0);
  const sizes = [
    ...new Map(
      facts.coffees
        .flatMap((c) => c.sizes)
        .filter((s) => s.packaging !== null)
        .map((s) => [s.label, { label: s.label, grams: s.grams, cents: s.packaging as Cents }] as const),
    ).values(),
  ].sort((a, b) => a.grams - b.grams);
  const wholesaleBag = facts.wholesale.packaging;
  return {
    from: w.from,
    until: w.until,
    isLast: from === book.lastWeek,
    places: PLACES.filter((p) => shop.page.length > 0 || p !== "eightblocks")
      .flatMap((p) => w.places.find((x) => x.place === p) ?? [])
      .map((p) => ({
        place: p.place,
        how: p.how,
        cents: p.sales,
        orders: p.orders,
        upTo: p.place === "eightblocks" ? null : upTo(p.place),
      })),
    beans: w.beans,
    greenLb: Math.round(w.greenLb),
    roastedLb: Math.round(w.roastedLb),
    packaging: w.packaging,
    sizes: [
      ...sizes.map((s) => ({ label: s.label, cents: s.cents })),
      ...(wholesaleBag === null ? [] : [{ label: `${facts.wholesale.bagLb} lb`, cents: wholesaleBag }]),
    ],
    fees: w.fees,
    rates: {
      counter: { rateBps: facts.rates.counter.rateBps, fixedCents: facts.rates.counter.fixed },
      website: { rateBps: facts.rates.website.rateBps, fixedCents: facts.rates.website.fixed },
    },
    postage: w.postage,
    boxCents: facts.rates.website.box,
    freePostageCents: facts.rates.website.freePostage,
    notSold: w.notSold,
    drinks: w.drinks.left,
    shop: w.shop,
    oneOffs: w.oneOffs,
    kept: w.kept,
    lastMonth:
      month && boughtLb > 0
        ? { month: last, boughtLb: Math.round(boughtLb), usedLb: Math.round(month.greenLb) }
        : null,
  };
}

/** A month against the same one a year before, and two notes that come back in the next one (Web 15.2). */
export function monthPage(at: OpenNumbers, key: string | null = null) {
  const { book, desk, today } = at;
  const known = book.monthsWithNumbers();
  const over = known.filter((m) => lastOfMonth(m) < today);
  // The first month counts only when the numbers begin with it.
  const first = book.firstWeek;
  const wholeMonths = over.filter((m) => first !== null && first <= addDays(firstOfMonth(m), 6));
  const month = key ?? wholeMonths.at(-1) ?? null;
  if (month === null) return null;
  if (!wholeMonths.includes(month)) throw new NotFound("month");
  const m = book.month(month);
  const beforeKey = monthOf(addMonths(firstOfMonth(month), -12));
  const before = wholeMonths.includes(beforeKey) ? book.month(beforeKey) : null;
  const bars = wholeMonths.filter((x) => x <= month).slice(-15);
  const same = bars.filter((x) => x.slice(5) === month.slice(5));
  const sum = (x: PeriodNumbers) => {
    const [shop = 0, once = 0] = dollarsThatAddUp([x.shop, x.oneOffs]);
    return {
      sales: whole(x.sales),
      bags: x.retailBags,
      // So that the lines of the page add up to what was kept.
      left: whole(x.kept) + shop + once,
      shop,
      oneOffs: once,
      kept: whole(x.kept),
    };
  };
  const now = monthOf(today);
  const running = book.numbers(firstOfMonth(now), addDays(today, -1));
  const all = wholeMonths.map((x) => ({ month: x, kept: book.month(x).kept }));
  const sameMonth = all.filter((x) => x.month.slice(5) === month.slice(5));
  const isBest = sameMonth.length > 1 && sameMonth.every((x) => x.kept <= m.kept);
  const daysSold = known.includes(now) ? lastKnownDay(at) : null;
  const next = monthOf(addMonths(firstOfMonth(month), 1));
  const noteDay = mondayOf(addDays(firstOfMonth(monthOf(addMonths(firstOfMonth(next), 1))), 6));
  const note = desk.monthNotes.find((n) => n.month === month) ?? null;
  const last = desk.monthNotes.find((n) => n.month === monthOf(addMonths(firstOfMonth(month), -1))) ?? null;
  const coffees = m.coffees
    .map((c) => ({ id: c.coffeeId, name: book.coffee(c.coffeeId)?.name ?? "", left: c.left }))
    .sort((a, b) => b.left - a.left);
  const weeks = daysBetween(m.from, m.until) / 7 + 1 / 7;
  return {
    month,
    older: wholeMonths.includes(monthOf(addMonths(firstOfMonth(month), -1)))
      ? monthOf(addMonths(firstOfMonth(month), -1))
      : null,
    newer: wholeMonths.includes(next) ? next : null,
    title: monthTitle(MONTH_NAMES[Number(month.slice(5)) - 1] ?? "", m.kept),
    kept: m.kept,
    complete: m.missing.length === 0,
    isBest,
    bars: bars.map((x) => {
      const n = book.month(x);
      return { month: x, sales: n.sales, kept: n.kept, keptBps: n.keptBps, isSame: same.includes(x) };
    }),
    now: sum(m),
    before: before ? sum(before) : null,
    best: coffees[0]
      ? { name: coffees[0].name, leftAWeek: cents(Math.round(coffees[0].left / weeks)) }
      : null,
    note: { wentWell: note?.wentWell ?? null, toChange: note?.toChange ?? null },
    noteBefore:
      last && (last.wentWell || last.toChange)
        ? { month: last.month, wentWell: last.wentWell, toChange: last.toChange }
        : null,
    /** The day on which the two notes come back. */
    comesBackOn: noteDay,
    running:
      month === monthOf(addMonths(firstOfMonth(now), -1)) && daysSold && daysSold >= firstOfMonth(now)
        ? { month: now, cents: running.sales, days: daysBetween(firstOfMonth(now), daysSold) + 1 }
        : null,
    goal: desk.goal
      ? cents(Math.round((desk.goal.amount * (daysBetween(firstOfMonth(now), lastOfMonth(now)) + 1)) / 7))
      : null,
    goalDays: daysBetween(firstOfMonth(now), lastOfMonth(now)) + 1,
  };
}
const MONTH_NAMES =
  "January February March April May June July August September October November December".split(" ");

/** The last day that every one of their places has a number for. */
function lastKnownDay(at: OpenNumbers): PlainDate | null {
  const days = OWN_PLACES.filter((p) => at.book.sellsAt(p)).map((p) => lastDayOf(at, p));
  if (days.length === 0) return addDays(at.today, -1);
  return days.reduce<PlainDate | null>(
    (a, d) => (a === null || d === null ? null : d < a ? d : a),
    days[0] ?? null,
  );
}

export const SALES_WEEKS = [13, 26, 52] as const;
export type SalesWeeks = (typeof SALES_WEEKS)[number];

/** What was sold, by place, week, hour and coffee (Web 15.3). */
export async function salesPage(at: OpenNumbers, span: SalesWeeks = 13) {
  const { book, desk, shop } = at;
  const weeks = book.weeks(span);
  const first = weeks[0];
  const last = weeks.at(-1);
  if (!first || !last) return null;
  const old = (w: PeriodNumbers) => {
    const monday = addDays(w.from, -364);
    return book.firstWeek !== null && monday >= book.firstWeek ? book.week(monday) : null;
  };
  const before = weeks.map(old);
  const hasYear = before.every((w) => w !== null);
  const total = weeks.reduce((n, w) => n + w.sales, 0);
  const totalBefore = hasYear ? before.reduce((n, w) => n + (w?.sales ?? 0), 0) : null;
  const eight = book.completeWeeks(8);
  const hourly =
    eight.length >= 4 && eight.every((w) => w.places.every((p) => p.place !== "counter" || p.how === "file"))
      ? await at.tx.numbers.hours(shop.id, eight[0]?.from ?? last.from, last.until, shop.timeZone)
      : [];
  const typed = weeks.some((w) => w.places.some((p) => p.how === "typed"));
  const coffees = new Map<string, number>();
  for (const w of eight)
    for (const c of w.coffees) coffees.set(c.coffeeId, (coffees.get(c.coffeeId) ?? 0) + c.sales);
  return {
    from: first.from,
    until: last.until,
    weeks: span,
    /** So many weeks we know. A longer time cannot be chosen yet. */
    known: book.weeks(52).length,
    title: salesTitle(cents(total), totalBefore === null ? null : cents(totalBefore)),
    rows: weeks.map((w, i) => ({
      from: w.from,
      until: w.until,
      places: PLACES.map((place) => ({
        place,
        cents: w.places.find((p) => p.place === place)?.sales ?? cents(0),
      })),
      cents: w.sales,
      before: hasYear ? (before[i]?.sales ?? null) : null,
      complete: w.missing.length === 0,
    })),
    marks: desk.notes
      .filter((n) => n.on >= first.from && n.on <= last.until && n.body.length <= 26)
      .map(noteOf),
    places: PLACES.filter((p) => weeks.some((w) => w.places.some((x) => x.place === p))).map((place) => {
      const of = (
        list: readonly (PeriodNumbers | null)[],
        pick: (p: PeriodNumbers["places"][number]) => number,
      ) =>
        list.reduce(
          (n, w) => n + (w?.places.reduce((a, p) => a + (p.place === place ? pick(p) : 0), 0) ?? 0),
          0,
        );
      const sales = of(weeks, (p) => p.sales);
      const then = hasYear ? of(before, (p) => p.sales) : null;
      return {
        place,
        cents: cents(sales),
        shareBps: total > 0 ? Math.round((sales / total) * 10_000) : 0,
        bags: of(weeks, (p) => p.bags),
        left: cents(of(weeks, (p) => p.left)),
        leftBps: sales > 0 ? Math.round((of(weeks, (p) => p.left) / sales) * 10_000) : 0,
        before: then === null ? null : cents(then),
        changePercent: then === null || then <= 0 ? null : Math.round((sales / then - 1) * 100),
      };
    }),
    wholesaleBagLb: desk.setting.wholesaleBagLb,
    hours: hoursOf(hourly, eight.length),
    coffees: typed
      ? null
      : [...coffees]
          .map(([id, sum]) => ({
            id,
            name: book.coffee(id)?.name ?? "",
            cents: cents(Math.round(sum / Math.max(1, eight.length))),
          }))
          .sort((a, b) => b.cents - a.cents),
  };
}

/** Bags in an open hour, average of the weeks. And the hours in which two people have something to do. */
function hoursOf(
  rows: readonly { readonly weekday: number; readonly hour: number; readonly bags: number }[],
  weeks: number,
) {
  if (rows.length === 0 || weeks === 0) return null;
  const hours = rows.map((r) => r.hour);
  const from = Math.min(...hours);
  const until = Math.max(...hours);
  const span = Array.from({ length: until - from + 1 }, (_, i) => from + i);
  const days = [1, 2, 3, 4, 5, 6, 0].filter((d) => rows.some((r) => r.weekday === d));
  const table = days.map((d) => ({
    weekday: d,
    bags: span.map((h) => Math.round((rows.find((r) => r.weekday === d && r.hour === h)?.bags ?? 0) / weeks)),
  }));
  const sums = table.map((r) => ({ weekday: r.weekday, bags: r.bags.reduce((a, b) => a + b, 0) }));
  const all = sums.reduce((n, s) => n + s.bags, 0);
  const strong = [...sums].sort((a, b) => b.bags - a.bags);
  // Five bags or more in two hours in a row: two people at the counter.
  const busy = table.flatMap((r) => {
    let best: { from: number; until: number } | null = null;
    for (let i = 0; i < r.bags.length; i++) {
      if ((r.bags[i] ?? 0) < 5) continue;
      let j = i;
      while (j + 1 < r.bags.length && (r.bags[j + 1] ?? 0) >= 5) j++;
      if (j > i && (best === null || j - i > best.until - best.from)) best = { from: i, until: j };
      i = j;
    }
    return best ? [{ weekday: r.weekday, from: from + best.from, until: from + best.until + 1 }] : [];
  });
  const quietest = [...sums].sort((a, b) => a.bags - b.bags)[0];
  return {
    hours: span,
    rows: table,
    /** The days that carry the counter: together at least half of it. */
    strongest: all > 0 ? strong.slice(0, 2).map((s) => s.weekday) : [],
    strongestShare: all > 0 ? strong.slice(0, 2).reduce((n, s) => n + s.bags, 0) / all : 0,
    twoPeople: busy[0] ?? null,
    quietest: quietest?.weekday ?? null,
  };
}

/** One coffee on its own (Web 15.4). */
export async function coffeePage(at: OpenNumbers, coffeeId: string) {
  const { book, shop, desk } = at;
  const coffee = book.coffee(coffeeId);
  if (!coffee) throw new NotFound("coffee");
  const weeks = book.weeks(13);
  const eight = book.completeWeeks(8);
  const mine = (w: PeriodNumbers) => w.coffees.find((c) => c.coffeeId === coffeeId) ?? null;
  const taste = (await at.tx.numbers.taste(shop.id)).find((t) => t.coffeeId === coffeeId) ?? null;
  const lots = at.lotPlans().filter((l) => coffee.madeOf.some((m) => m.lotId === l.lotId));
  const lot = lots.length === 1 ? lots[0] : null;
  const small = [...coffee.sizes].sort((a, b) => a.grams - b.grams)[0] ?? null;
  const hereCard = { rateBps: shop.here.rateBps, fixed: shop.here.fixed };
  const bagFor = (place: "counter" | "website" | "eightblocks", o: { price?: Cents; grams?: number } = {}) =>
    book.bagAt(coffeeId, {
      place,
      ...o,
      ...(place === "eightblocks" ? { card: hereCard, commissionBps: shop.here.againBps } : {}),
    });
  const dearer = small ? bagFor("counter", { price: cents(small.price + 100) }) : null;
  const now = bagFor("counter");
  const big = coffee.sizes.find((s) => s.grams > 600 && s.grams < 1500) ?? null;
  const since = addDays(book.today, -91);
  const share = (place: "website" | "eightblocks") => {
    const rows = book.facts.sold.filter((r) => r.coffeeId === coffeeId && r.place === place && r.on >= since);
    const all = rows.reduce((n, r) => n + r.bags, 0);
    return { all, big: rows.reduce((n, r) => n + ((r.grams ?? 0) > 600 ? r.bags : 0), 0) };
  };
  const web = share("website");
  const here = share("eightblocks");
  const left = averageOf(eight, (w) => mine(w)?.left ?? 0);
  // One number a week does not say which coffees were in it.
  const missingFrom = OWN_PLACES.filter((place) =>
    eight.some((w) => w.places.some((p) => p.place === place && p.how === "typed" && p.sales > 0)),
  );
  return {
    id: coffee.id,
    name: coffee.name,
    word: at.coffeeWord(coffee.id),
    photo: shop.page.find((p) => p.id === coffee.id)?.photo ?? null,
    title: `${at.coffeeWord(coffee.id)} leaves you ${missingFrom.length > 0 && left > 0 ? "at least " : ""}${left < 0 ? "−" : ""}$${Math.abs(whole(left)).toLocaleString("en-US")} a week`,
    left,
    weeks: eight.length,
    bars: weeks.map((w) => ({ from: w.from, until: w.until, bags: Math.round(mine(w)?.bags ?? 0) })),
    bags: Math.round(eight.reduce((n, w) => n + (mine(w)?.bags ?? 0), 0)),
    sales: cents(eight.reduce((n, w) => n + (mine(w)?.sales ?? 0), 0)),
    lossBps: coffee.lossBps,
    lossFrom: coffee.lossFrom,
    taste: taste && {
      answers: taste.answers,
      again: taste.again,
      tooLight: taste.tooLight,
      tooSour: taste.tooSour,
      tooBitter: taste.tooBitter,
      tooDark: taste.tooDark,
      tastedOld: taste.tastedOld,
    },
    green: lot
      ? { lotId: lot.lotId, pounds: Math.round(lot.onHandLb), until: lot.runsOutOn }
      : lots.length > 1
        ? {
            lotId: null,
            pounds: Math.round(lots.reduce((n, l) => n + l.onHandLb, 0)),
            until: lots.reduce<PlainDate | null>(
              (a, l) => (l.runsOutOn && (a === null || l.runsOutOn < a) ? l.runsOutOn : a),
              null,
            ),
          }
        : null,
    size: small && { label: small.label, price: small.price },
    leaves: (["counter", "website", "eightblocks"] as const).flatMap((place) => {
      const bag = bagFor(place);
      return bag ? [{ place, left: bag.left }] : [];
    }),
    tryPrice:
      small && now && dearer
        ? { price: cents(small.price + 100), canLose: priceChange(now.left, dearer.left, 100).canLose }
        : null,
    tryBig: big
      ? {
          label: big.label,
          left: bagFor("eightblocks", { grams: big.grams })?.left ?? null,
          // "One customer in six takes it."
          webOneIn: web.big > 0 && web.all >= 16 ? Math.round(web.all / web.big) : null,
          here: here.big,
        }
      : null,
    missingFrom,
    wholesale: desk.setting.wholesaleBagLb,
  };
}

/** What each bag leaves, where the price of a bag goes, and how many bags pay for the shop (Web 15.5, 15.6). */
export function bagsPage(at: OpenNumbers) {
  const { book, shop, desk } = at;
  const usual = at.usual();
  const coffees = book.facts.coffees.filter((c) => c.onSale && c.parts.length === 0);
  const card = { rateBps: shop.here.rateBps, fixed: shop.here.fixed };
  const { againBps, firstBps } = shop.here;
  const partsOf = (bag: NonNullable<ReturnType<typeof book.bagAt>>) => ({
    price: bag.price,
    beans: bag.beans,
    packaging: bag.packaging,
    card: bag.card,
    commission: bag.commission,
    postage: bag.postage,
    left: bag.left,
    leftBps: bag.leftBps,
  });
  const ways = [
    ["counter", { place: "counter" }],
    ["website", { place: "website" }],
    ["here_own", { place: "eightblocks", card, commissionBps: 0 }],
    ["here_again", { place: "eightblocks", card, commissionBps: againBps }],
    ["here_first", { place: "eightblocks", card, commissionBps: firstBps }],
  ] as const;
  const rows = coffees.flatMap((c) => {
    const size = [...c.sizes].sort((a, b) => a.grams - b.grams)[0];
    if (!size) return [];
    const bags = ways.flatMap(([way, o]) => {
      const bag = book.bagAt(c.id, o);
      return bag ? [{ way, ...partsOf(bag) }] : [];
    });
    if (bags.length === 0) return [];
    const loss = 1 - c.lossBps / 10_000;
    const greenLb = size.grams / GRAMS_PER_LB / loss;
    const perLb = book.greenPerLb(c.id, mondayOf(book.today));
    const pound = (left: number) => cents(Math.round((left * GRAMS_PER_LB) / size.grams));
    const cafe = wholesaleBag(at, c.id);
    return [
      {
        id: c.id,
        name: c.name,
        word: at.coffeeWord(c.id),
        size: size.label,
        ways: bags,
        lossBps: c.lossBps,
        lossFrom: c.lossFrom,
        greenLb: Number(greenLb.toFixed(2)),
        greenPerLb: perLb === null ? null : cents(Math.round(perLb)),
        perPound: {
          counter: pound(bags.find((b) => b.way === "counter")?.left ?? 0),
          website: pound(bags.find((b) => b.way === "website")?.left ?? 0),
          eightblocks: pound(bags.find((b) => b.way === "here_again")?.left ?? 0),
          wholesale: cafe,
        },
      },
    ];
  });
  const counterLeft = rows.flatMap((r) => r.ways.filter((w) => w.way === "counter").map((w) => w.left));
  return {
    title: bagTitle(counterLeft),
    coffees: rows.sort((a, b) => (b.ways[0]?.left ?? 0) - (a.ways[0]?.left ?? 0)),
    /** Coffees of the page without a price of green. */
    unknown: coffees.filter((c) => !rows.some((r) => r.id === c.id)).map((c) => c.name),
    againBps,
    firstBps,
    isPartner: shop.here.isPartner,
    wholesaleBagLb: desk.setting.wholesaleBagLb,
    sellsWholesale: book.sellsAt("wholesale"),
    usual: usual && {
      shop: usual.shop,
      wholesaleLeft: usual.wholesaleLeft,
      wholesaleBags: usual.wholesaleBags,
      toEarn: cents(Math.max(0, usual.shop - usual.wholesaleLeft)),
      leftPerBag: usual.leftPerBag,
      bagsForShop: usual.bagsForShop,
      bags: usual.bags,
      weeks: usual.weeks,
    },
    /** The two coffees that could do more, and one that comes in one size only. */
    tips: bagTips(at),
  };
}

/** What a pound of a coffee leaves at a café: at what they paid lately, else at the usual price. */
function wholesaleBag(at: OpenNumbers, coffeeId: string): Cents | null {
  const { book } = at;
  if (!book.sellsAt("wholesale")) return null;
  const { facts } = book;
  const since = addDays(book.today, -182);
  const rows = facts.sold.filter(
    (r) => r.place === "wholesale" && r.coffeeId === coffeeId && r.on >= since && r.bags > 0 && r.grams,
  );
  const lb = rows.reduce((n, r) => n + (r.bags * (r.grams ?? 0)) / GRAMS_PER_LB, 0);
  const paid = rows.reduce((n, r) => n + r.cents, 0);
  const small = [...(book.coffee(coffeeId)?.sizes ?? [])].sort((a, b) => a.grams - b.grams)[0];
  const usual = facts.wholesale.centsPerLb ?? (small ? (small.price * GRAMS_PER_LB) / small.grams / 2 : null);
  const perLb = lb > 0 ? paid / lb : usual;
  if (perLb === null) return null;
  const grams = Math.round(facts.wholesale.bagLb * GRAMS_PER_LB);
  const bag = book.bagAt(coffeeId, {
    place: "wholesale",
    grams,
    price: cents(Math.round(perLb * facts.wholesale.bagLb)),
  });
  return bag ? cents(Math.round(bag.left / facts.wholesale.bagLb)) : null;
}

function bagTips(at: OpenNumbers) {
  const { book, shop } = at;
  const page = shop.page.filter((p) => !p.isSet).map((p) => p.id);
  const bags = page.flatMap((id) => {
    const bag = book.bagAt(id, { place: "counter" });
    return bag ? [{ id, bag }] : [];
  });
  const endsOn = (id: string) =>
    at
      .lotPlans()
      .find(
        (l) =>
          l.isLast && l.days <= 28 && (book.coffee(id)?.madeOf.some((m) => m.lotId === l.lotId) ?? false),
      )?.runsOutOn ?? null;
  const least = [...bags].sort((a, b) => a.bag.leftBps - b.bag.leftBps)[0];
  const dearer = least
    ? book.bagAt(least.id, { place: "counter", price: cents(least.bag.price + 100) })
    : null;
  const most = [...bags].sort((a, b) => b.bag.left - a.bag.left);
  const ending = most.slice(0, 2).find((m) => endsOn(m.id) !== null) ?? null;
  const show = most.filter((m) => endsOn(m.id) === null).slice(0, 2);
  const oneSize = page.filter((id) => (book.coffee(id)?.sizes.filter((s) => s.onSale).length ?? 0) === 1);
  const example = page.flatMap((id) => {
    const big = book.coffee(id)?.sizes.find((s) => s.onSale && s.grams > 600 && s.grams < 1500);
    const bag = big ? book.bagAt(id, { place: "counter", grams: big.grams }) : null;
    return big && bag ? [{ name: at.coffeeWord(id), label: big.label, left: bag.left }] : [];
  })[0];
  return {
    ask:
      least && dearer && bags.length > 1
        ? {
            coffeeId: least.id,
            name: at.coffeeWord(least.id),
            centsOfDollar: Math.round(least.bag.leftBps / 100),
            canLose: priceChange(least.bag.left, dearer.left, 100).canLose,
          }
        : null,
    show:
      show.length === 2 && !show.every((s) => page.slice(0, 2).includes(s.id))
        ? {
            names: show.map((s) => at.coffeeWord(s.id)),
            ending: ending ? { name: at.coffeeWord(ending.id), on: endsOn(ending.id) } : null,
          }
        : null,
    bigger: oneSize.length > 0 ? { names: oneSize.map(at.coffeeWord), example: example ?? null } : null,
  };
}

/** Who comes back, and who has gone quiet (Web 15.7). */
export async function customersPage(at: OpenNumbers) {
  const people = await at.people();
  const { book, desk } = at;
  const hasFile = desk.files.some((f) => f.kind === "sales");
  return {
    title: peopleTitle(people.curves),
    hasFile,
    known: people.known,
    inYear: people.inYear,
    inEightWeeks: people.inEightWeeks,
    newInEightWeeks: people.newInEightWeeks,
    newFromEightBlocks: people.newFromEightBlocks,
    spentInYear: people.spentInYear,
    weeks: [...COMES_BACK_WEEKS],
    curves: people.curves.map((c) => ({ by: c.by, people: c.people, points: [...c.points] })),
    keeps: people.keeps.map((k) => ({ by: k.by, percent: Math.round(k.share * 100), people: k.people })),
    /** All of them. The list below holds the twelve who bought the most. */
    quietCount: people.quiet.filter((q) => q.name !== null).length,
    // Somebody we brought is a number here, and we write to them ourselves.
    quiet: people.quiet
      .filter((q) => q.name !== null)
      .slice(0, 12)
      .map((q) => ({
        person: q.person,
        name: q.name ?? "",
        mayWrite: q.mayWrite,
        everyWeeks: Math.max(1, Math.round(q.everyDays / 7)),
        lastOn: q.lastOn,
        coffee: q.usual.coffeeId ? at.coffeeWord(q.usual.coffeeId) : null,
        size: sizeOf(book, q.usual.coffeeId, q.usual.grams),
        quantity: q.usual.quantity,
        bags: q.bags,
      })),
  };
}
const sizeOf = (book: OpenNumbers["book"], coffeeId: string | null, grams: number | null): string | null =>
  coffeeId === null || grams === null
    ? null
    : (book.coffee(coffeeId)?.sizes.find((s) => Math.abs(s.grams - grams) <= 2)?.label ??
      `${Number((grams / GRAMS_PER_LB).toFixed(1))} lb`);

/** What was sold here, what we took, and whether it was worth it (Web 9.3). */
export async function herePage(at: OpenNumbers) {
  const { book, shop } = at;
  const until = addDays(book.lastWeek, 6);
  const from = addDays(until, -27);
  const orders = await at.tx.numbers.hereOrders(shop.id, addDays(from, -365), until);
  const inTime = orders.filter((o) => o.on >= from);
  const taste = await at.tx.numbers.taste(shop.id);
  const weeks = [0, 7, 14, 21].map((n) => book.week(addDays(from, n)));
  const place = (w: PeriodNumbers) => w.places.find((p) => p.place === "eightblocks");
  const sales = weeks.reduce((n, w) => n + (place(w)?.sales ?? 0), 0);
  const left = weeks.reduce((n, w) => n + (place(w)?.left ?? 0), 0);
  const commission = inTime.reduce((n, o) => n + o.commission, 0);
  const news = new Set(inTime.filter((o) => o.by === "first").map((o) => o.person));
  const again = [...news].filter((p) => inTime.filter((o) => o.person === p).length > 1).length;
  const rows = book.facts.sold.filter((r) => r.place === "eightblocks" && r.on >= from && r.on <= until);
  const coffees = new Map<string, { bags: number; sum: number }>();
  for (const r of rows) {
    if (!r.coffeeId) continue;
    const before = coffees.get(r.coffeeId) ?? { bags: 0, sum: 0 };
    coffees.set(r.coffeeId, { bags: before.bags + r.bags, sum: before.sum + r.cents });
  }
  const spent = news.size >= 5 ? (await at.people()).spentInYear : null;
  return {
    from,
    until,
    title:
      inTime.length === 0
        ? "Nothing sold here yet"
        : `Eight Blocks brought you $${whole(cents(sales)).toLocaleString("en-US")} in four weeks`,
    sales: cents(sales),
    orders: inTime.length,
    commission: cents(commission),
    commissionBps: sales > 0 ? Math.round((commission / sales) * 10_000) : 0,
    left: cents(left),
    hasCosts: rows.every(
      (r) => r.coffeeId !== null && book.beansIn(r.coffeeId, r.grams ?? 340, r.on) !== null,
    ),
    newPeople: news.size,
    cameAgain: again,
    byKind: {
      own: inTime.filter((o) => o.by === "own").length,
      first: inTime.filter((o) => o.by === "first").length,
      again: inTime.filter((o) => o.by === "again").length,
    },
    /** What these new people may bring in a year, if they buy as often as the others. Null: too few to say. */
    inYear: spent === null ? null : cents(Math.round((news.size * spent) / 1000) * 1000),
    coffees: [...coffees]
      .map(([id, c]) => {
        const t = taste.find((x) => x.coffeeId === id);
        return {
          id,
          name: book.coffee(id)?.name ?? "",
          bags: c.bags,
          cents: cents(c.sum),
          taste: t ? { again: t.again, answers: t.answers } : null,
        };
      })
      .sort((a, b) => b.cents - a.cents),
  };
}

/** An average week of the last eight, as the page "What if" moves it. */
export function whatIfBase(at: OpenNumbers): WhatIfBase | null {
  const weeks = at.book.completeWeeks(8);
  if (weeks.length === 0) return null;
  const { book } = at;
  const mean = (pick: (w: PeriodNumbers) => number) => weeks.reduce((n, w) => n + pick(w), 0) / weeks.length;
  const of = (w: PeriodNumbers, isWholesale: boolean, pick: (p: PeriodNumbers["places"][number]) => number) =>
    w.places.reduce((n, p) => n + ((p.place === "wholesale") === isWholesale ? pick(p) : 0), 0);
  const small = (w: PeriodNumbers) => {
    const rows = book.facts.sold.filter((r) => mondayOf(r.on) === w.from && r.place !== "wholesale");
    const all = rows.reduce((n, r) => n + r.bags, 0);
    const few = rows.reduce((n, r) => n + ((r.grams ?? 0) <= 600 ? r.bags : 0), 0);
    return w.retailBags * (all > 0 ? few / all : 1);
  };
  return {
    bags: Math.round(mean((w) => w.retailBags)),
    smallBags: mean(small),
    retailLeft: mean((w) => of(w, false, (p) => p.left)),
    wholesaleLeft: mean((w) => of(w, true, (p) => p.left)),
    retailBeans: mean((w) => of(w, false, (p) => p.beans)),
    wholesaleBeans: mean((w) => of(w, true, (p) => p.beans)),
    shop: mean((w) => w.shop + w.oneOffs - w.drinks.left + w.notSold),
    cardBps: 275,
  };
}

/** The page "What if" (Web 16.12): the week it moves, and how things stand now beside each slider. */
export function whatIfPage(at: OpenNumbers) {
  const base = whatIfBase(at);
  if (!base) return { base: null, now: null };
  const { book } = at;
  const weeks = book.completeWeeks(8);
  const coffees = book.facts.coffees.flatMap((c) => {
    const bag = c.onSale && c.parts.length === 0 ? book.bagAt(c.id, { place: "counter" }) : null;
    const sold = weeks.reduce((n, w) => n + (w.coffees.find((x) => x.coffeeId === c.id)?.bags ?? 0), 0);
    return bag && bag.price > 0 ? [{ id: c.id, name: at.coffeeWord(c.id), price: bag.price, sold }] : [];
  });
  const prices = coffees.map((c) => c.price);
  const greenLb = weeks.reduce((n, w) => n + w.greenLb, 0);
  const beans = weeks.reduce((n, w) => n + w.places.reduce((a, p) => a + p.beans, 0), 0);
  // The coffee that sells most shows soonest whether a dollar more was a good idea.
  const [most] = [...coffees].sort((a, b) => b.sold - a.sold);
  return {
    base,
    now: {
      lowPrice: prices.length > 0 ? cents(Math.min(...prices)) : null,
      highPrice: prices.length > 0 ? cents(Math.max(...prices)) : null,
      greenPerLb: greenLb > 0 ? cents(Math.round(beans / greenLb)) : null,
      shop: averageOf(weeks, (w) => w.shop),
      most: most ? { id: most.id, name: most.name, price: most.price } : null,
    },
  };
}

/** One number to reach, and three ways to it (Web 15.10). */
export function goalPage(at: OpenNumbers) {
  const { book, desk } = at;
  const { goal } = desk;
  const weeks = book.weeks(26);
  const points = weeks.flatMap((w) => {
    const last = book.completeWeeks(8, w.from);
    return last.length < 4 && weeks.length > 8
      ? []
      : [{ until: w.until, kept: averageOf(last, (x) => x.kept) }];
  });
  const usual = at.usual();
  const base = whatIfBase(at);
  const now = usual?.kept ?? null;
  const gap = goal && now !== null ? cents(goal.amount - now) : null;
  let ways = null;
  if (goal && gap !== null && gap > 0 && usual && usual.leftPerBag > 0 && base) {
    const bags = Math.ceil(gap / usual.leftPerBag);
    const dollar = whatIf(base, { price: 100, bags: 0, green: 0, shop: 0 });
    const more = dollar.after - dollar.now;
    const each = usual.leftPerBag + (base.smallBags / Math.max(1, base.bags)) * 97;
    const top = [...book.facts.coffees]
      .filter((c) => c.onSale && c.parts.length === 0)
      .flatMap((c) => {
        const left = wholesaleBag(at, c.id);
        const sold = book
          .completeWeeks(8)
          .reduce((n, w) => n + (w.coffees.find((x) => x.coffeeId === c.id)?.bags ?? 0), 0);
        return left === null ? [] : [{ id: c.id, left: cents(left * desk.setting.wholesaleBagLb), sold }];
      })
      .sort((a, b) => b.sold - a.sold)[0];
    const cafe = top ? cents(top.left * 3) : null;
    ways = {
      bags,
      bagsADay: Math.max(1, Math.round(bags / (at.shop.openDays.length || 5))),
      openDays: at.shop.openDays.length || 5,
      dollarBrings: cents(more),
      bagsWithDollar: Math.max(0, Math.ceil((gap - more) / each)),
      cafe:
        top && cafe && cafe > 0
          ? {
              name: at.coffeeWord(top.id),
              bagLb: desk.setting.wholesaleBagLb,
              leaves: cafe,
              cafes: Math.ceil(gap / cafe),
            }
          : null,
    };
  }
  return {
    title: goal && now !== null ? goalTitle(now, goal.amount) : "One number to reach",
    goal: goal ? { cents: goal.amount, by: goal.by } : null,
    now,
    gap,
    points,
    // The hill of December stands in the last half year from January to June.
    hasDecember: points.some((p) => p.until.slice(5, 7) === "12"),
    leftPerBag: usual?.leftPerBag ?? null,
    ways,
  };
}

/** How exact the last week is, and what makes it better (Web 18.5). */
export function firstAnswer(at: OpenNumbers) {
  const { book, desk } = at;
  if (book.firstWeek === null) return null;
  const w = book.week(book.lastWeek);
  const usual = usualWeek(book);
  const exact = howExact(book, w, { hasBills: hasBills(desk) });
  const sold = [...w.coffees].sort((a, b) => b.bags - a.bags)[0];
  const best =
    book.facts.coffees.find((c) => c.id === sold?.coffeeId) ??
    book.facts.coffees.find((c) => c.onSale && c.parts.length === 0);
  const bag = best ? book.bagAt(best.id, { place: "counter" }) : null;
  // One point of loss more or less, in a week of this coffee.
  const point = best ? greenPoint(at, best.id, w) : null;
  const power = desk.regular.find((r) => r.category === "power_gas");
  return {
    title: weekTitle(w.kept, { complete: w.missing.length === 0, about: true }),
    from: w.from,
    until: w.until,
    went: whereItWent(w),
    kept: w.kept,
    keptBps: w.keptBps,
    withinPercent: exact.withinPercent,
    guesses: exact.guesses.length,
    bag: best && bag ? { name: at.coffeeWord(best.id), label: smallestLabel(best), left: bag.left } : null,
    bagsForShop: usual?.bagsForShop ?? null,
    hasWholesale: book.sellsAt("wholesale"),
    weigh:
      best && best.lossFrom !== "weighed" && point !== null
        ? { id: best.id, name: at.coffeeWord(best.id), lossBps: best.lossBps, pointCents: point }
        : null,
    counted: desk.counted.length > 0,
    power: power && !desk.expenses.some((e) => e.regularId === power.id) ? { cents: power.amount } : null,
  };
}
const smallestLabel = (c: {
  readonly sizes: readonly { readonly label: string; readonly grams: number }[];
}): string => [...c.sizes].sort((a, b) => a.grams - b.grams)[0]?.label ?? "";
function greenPoint(at: OpenNumbers, coffeeId: string, w: PeriodNumbers): Cents | null {
  const { book } = at;
  const coffee = book.coffee(coffeeId);
  const perLb = book.greenPerLb(coffeeId, w.from);
  if (!coffee || perLb === null) return null;
  const known = w.coffees.find((c) => c.coffeeId === coffeeId)?.roastedLb;
  const lb =
    known && known > 0 ? known : w.roastedLb / Math.max(1, book.facts.coffees.filter((c) => c.onSale).length);
  const greenAt = (share: number) => lb / (1 - share);
  const loss = coffee.lossBps / 10_000;
  return cents(Math.round((greenAt(loss + 0.01) - greenAt(loss)) * perLb));
}

/** A note that explains a bump next year (Web 15.11), or the week of today when no day is given. */
export function checkDay(day: PlainDate, today: PlainDate): PlainDate {
  if (day > addDays(today, 366) || day < addDays(today, -1100))
    throw new Refused("invalid_request", { field: "on" });
  return day;
}
