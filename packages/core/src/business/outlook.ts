import { type Cents, cents } from "../shared/money";
import { addDays, daysBetween, mondayOf, type PlainDate, plainDate, weekday } from "../shared/plain-date";
import type { Book, PeriodNumbers } from "./book";
import { type Forecast, forecast, MIN_WEEKS } from "./forecast";
import { type GreenPlan, greenPlan } from "./green";

// What comes next, week by week: how many bags, how much green, when to order it (Web 16.1 to 16.5). Plain enough
// that an owner can check it by hand: docs/NUMBERS.md, part 2.

/** Something only the owner knows: a market, a new café. */
export interface PlanEvent {
  readonly id: string;
  readonly name: string;
  readonly from: PlainDate;
  /** The last day on which it happens again. Null: it goes on. */
  readonly until: PlainDate | null;
  readonly again: "once" | "every_week" | "every_month" | "every_year";
  readonly extraBags: number;
  /** Null: the usual mix. */
  readonly coffeeId: string | null;
}
export interface DaysOff {
  readonly from: PlainDate;
  readonly until: PlainDate;
}
export interface OutlookInput {
  readonly events: readonly PlanEvent[];
  readonly daysOff: readonly DaysOff[];
  /** Weekdays on which the counter is open. */
  readonly openDays: readonly number[];
  /** "This will happen again next year": then that week counts fully, not by half. */
  readonly everyYear: readonly PlainDate[];
}
export const NOTHING_PLANNED: OutlookInput = { events: [], daysOff: [], openDays: [], everyYear: [] };

const WEEKS_IN_YEAR = 52;
const weekOfYear = (monday: PlainDate): number =>
  Math.min(WEEKS_IN_YEAR - 1, Math.floor(daysBetween(plainDate(`${monday.slice(0, 4)}-01-01`), monday) / 7));

/** Days in a week on which an event takes place. */
export function eventIn(event: PlanEvent, monday: PlainDate): number {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  return days.filter((d) => {
    if (d < event.from || (event.until !== null && d > event.until)) return false;
    if (event.again === "once") return event.until === null ? d === event.from : true;
    if (event.again === "every_week") return weekday(d) === weekday(event.from);
    if (event.again === "every_month") return d.slice(8) === event.from.slice(8);
    return d.slice(5) === event.from.slice(5);
  }).length;
}
/** More bags in this week than usual. A market of two days brings its bags once. */
const extraIn = (events: readonly PlanEvent[], monday: PlainDate): number =>
  events.reduce((n, e) => n + (eventIn(e, monday) > 0 ? e.extraBags : 0), 0);

/** The part of a week in which the shop is open, from its days off. */
function openShare(o: OutlookInput, monday: PlainDate): number {
  const open = o.openDays.length > 0 ? o.openDays : [0, 1, 2, 3, 4, 5, 6];
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) =>
    open.includes(weekday(d)),
  );
  const off = days.filter((d) => o.daysOff.some((x) => x.from <= d && x.until >= d)).length;
  return days.length === 0 ? 1 : 1 - off / days.length;
}

/**
 * How the year goes, as one factor for each of its weeks. From the last whole year that we know, and only halfway,
 * because one year can be luck. Null: there is no year yet.
 */
export function yearOf(
  book: Book,
  o: OutlookInput,
): { readonly at: (monday: PlainDate) => number; readonly year: readonly PeriodNumbers[] } | null {
  const { lastWeek, firstWeek } = book;
  if (firstWeek === null) return null;
  // The last calendar year if it is complete, else the last 52 weeks.
  const january = mondayOf(plainDate(`${Number(lastWeek.slice(0, 4)) - 1}-01-07`));
  const from = january >= firstWeek ? january : addDays(lastWeek, -7 * (WEEKS_IN_YEAR - 1));
  if (from < firstWeek) return null;
  const year = Array.from({ length: WEEKS_IN_YEAR }, (_, i) => book.week(addDays(from, 7 * i)));
  const known = year.filter((w) => w.missing.length === 0);
  if (known.length < WEEKS_IN_YEAR - 6) return null;
  const mean = known.reduce((n, w) => n + w.retailBags, 0) / known.length;
  if (mean <= 0) return null;
  // A week without a number takes the average, so that it moves nothing.
  const bags = year.map((w) => (w.missing.length === 0 ? w.retailBags : mean));
  const again = new Set(o.everyYear.map((d) => weekOfYear(mondayOf(d))));
  const factor = new Map<number, number>();
  for (const [i, w] of year.entries()) {
    const n = weekOfYear(w.from);
    const around = [-1, 0, 1].map((d) => bags[(i + d + bags.length) % bags.length] ?? mean);
    const smooth = around.reduce((a, b) => a + b, 0) / 3 / mean;
    factor.set(n, again.has(n) ? (bags[i] ?? mean) / mean : 1 + (smooth - 1) * 0.5);
  }
  return { at: (monday) => factor.get(weekOfYear(monday)) ?? 1, year };
}

export interface Outlook extends Forecast {
  /** The Monday of each point. The first one is the week that runs now. */
  readonly mondays: readonly PlainDate[];
  /** The complete weeks behind it, oldest first. */
  readonly history: readonly { readonly monday: PlainDate; readonly bags: number }[];
  readonly hasSeason: boolean;
}

/** One forecast for anything that is counted week by week. */
function ahead(
  book: Book,
  o: OutlookInput,
  weeks: number,
  pick: (w: PeriodNumbers) => number,
  extra: (monday: PlainDate) => number,
  /** How strongly the season counts for it. */
  bend: number,
): Outlook | null {
  // Weeks with days off, and weeks that are not complete, say nothing about a usual one.
  const past = book.weeks(26).filter((w) => w.missing.length === 0 && openShare(o, w.from) === 1);
  if (past.length < MIN_WEEKS) return null;
  const year = yearOf(book, o);
  const season = (monday: PlainDate) => 1 + ((year?.at(monday) ?? 1) - 1) * bend;
  const mondays = Array.from({ length: weeks }, (_, i) => addDays(book.lastWeek, 7 * (i + 1)));
  const found = forecast({
    history: past.map(pick),
    horizon: weeks,
    season: [...past.map((w) => season(w.from)), ...mondays.map((d) => season(d) * openShare(o, d))],
    extra: mondays.map(extra),
  });
  return {
    ...found,
    mondays,
    history: past.map((w) => ({ monday: w.from, bags: pick(w) })),
    hasSeason: year !== null,
  };
}

/** Bags in each week to come, without wholesale. Null: under four complete weeks nobody can say. */
export const bagsAhead = (book: Book, o: OutlookInput, weeks: number): Outlook | null =>
  ahead(
    book,
    o,
    weeks,
    (w) => w.retailBags,
    (monday) => extraIn(o.events, monday),
    1,
  );

/** What an event takes of one coffee, in roasted pounds. The usual mix goes by what was sold lately. */
function eventPounds(book: Book, o: OutlookInput, coffeeId: string, monday: PlainDate): number {
  const LB = 340.194 / 453.592;
  const recent = book.completeWeeks(8);
  const all = recent.reduce((n, w) => n + w.coffees.reduce((a, c) => a + c.bags, 0), 0);
  const mine = recent.reduce((n, w) => n + (w.coffees.find((c) => c.coffeeId === coffeeId)?.bags ?? 0), 0);
  const share = all > 0 ? mine / all : 0;
  return o.events.reduce((n, e) => {
    if (eventIn(e, monday) === 0) return n;
    return n + e.extraBags * LB * (e.coffeeId === null ? share : e.coffeeId === coffeeId ? 1 : 0);
  }, 0);
}

/** Green of one coffee that a week took: from its bags, or from the scale when only totals were typed. */
const greenOf = (book: Book, coffeeId: string) => (w: PeriodNumbers) => {
  const sold = w.coffees.find((c) => c.coffeeId === coffeeId)?.greenLb;
  const typed = w.places.some((p) => p.how === "typed");
  if (sold !== undefined && !typed) return sold;
  return Math.max(sold ?? 0, book.greenUsed(coffeeId, addDays(w.from, -1), w.until));
};

/** Pounds of a green lot in each week to come. Null: nobody can say yet. */
export function greenAhead(book: Book, o: OutlookInput, lotId: string, weeks: number): number[] | null {
  const into = book.facts.coffees.flatMap((c) => {
    const share = c.madeOf.find((m) => m.lotId === lotId)?.shareBps ?? 0;
    return share > 0 ? [{ coffee: c, share: share / 10_000 }] : [];
  });
  if (into.length === 0) return null;
  const sum = Array.from({ length: weeks }, () => 0);
  let any = false;
  for (const { coffee, share } of into) {
    const loss = 1 - coffee.lossBps / 10_000;
    // A single coffee swings less with the season than the whole shop does.
    const found = ahead(
      book,
      o,
      weeks,
      (w) => greenOf(book, coffee.id)(w) * 100,
      (monday) => (eventPounds(book, o, coffee.id, monday) / loss) * 100,
      0.6,
    );
    if (!found) return null;
    any = true;
    for (const [i, p] of found.points.entries()) sum[i] = (sum[i] ?? 0) + (p.expected / 100) * share;
  }
  return any ? sum : null;
}

/** What the desk knows about a lot besides its pounds. */
export interface LotTerms {
  readonly id: string;
  readonly supplierId: string | null;
  readonly leadDays: number;
  readonly safetyDays: number;
  readonly bagLb: number;
  /** The importer has no more of it. */
  readonly isLast: boolean;
  /** Ordered and not here yet. */
  readonly onItsWayLb: number;
}
export interface LotAhead extends GreenPlan {
  readonly lotId: string;
  readonly supplierId: string | null;
  readonly onHandLb: number;
  /** Green in the week that comes. */
  readonly aWeekLb: number;
  /** Days until it runs out. A year at most. */
  readonly days: number;
  readonly centsPerLb: Cents | null;
  readonly bags: number;
  readonly bagLb: number;
  readonly isLast: boolean;
}

/** Six weeks and the spare days: that is what one order covers. */
export const COVER_WEEKS = 6;
const LOOK_WEEKS = 10;

/** How long each green coffee lasts, and when to order the next. The one that runs out first stands first. */
export function lotsAhead(book: Book, o: OutlookInput, lots: readonly LotTerms[]): LotAhead[] {
  return lots
    .flatMap((lot): LotAhead[] => {
      const onHandLb = book.onHand(lot.id, book.today);
      if (onHandLb === null) return [];
      const use = greenAhead(book, o, lot.id, LOOK_WEEKS);
      const centsPerLb = lastPrice(book, lot.id);
      if (use === null || use.every((x) => x === 0)) {
        return [
          {
            lotId: lot.id,
            supplierId: lot.supplierId,
            onHandLb,
            aWeekLb: 0,
            days: 365,
            centsPerLb,
            bags: 0,
            bagLb: lot.bagLb,
            isLast: lot.isLast,
            runsOutOn: null,
            orderBy: null,
            state: "fine",
            suggestLb: 0,
            suggestCents: cents(0),
          },
        ];
      }
      const plan = greenPlan({
        today: book.today,
        onHandLb: onHandLb + lot.onItsWayLb,
        usePerWeekLb: use,
        leadDays: lot.leadDays,
        safetyDays: lot.safetyDays,
        bagLb: lot.bagLb,
        coverWeeks: COVER_WEEKS,
        centsPerLb: centsPerLb ?? cents(0),
      });
      return [
        {
          ...plan,
          lotId: lot.id,
          supplierId: lot.supplierId,
          onHandLb,
          aWeekLb: use[0] ?? 0,
          days: plan.runsOutOn ? daysBetween(book.today, plan.runsOutOn) : 365,
          centsPerLb,
          bags: Math.round(plan.suggestLb / lot.bagLb),
          bagLb: lot.bagLb,
          isLast: lot.isLast,
        },
      ];
    })
    .sort((a, b) => a.days - b.days);
}

/** What the last invoice says. The next one is likely to say the same. */
export function lastPrice(book: Book, lotId: string): Cents | null {
  const arrived = book.lot(lotId)?.arrived ?? [];
  return arrived.length === 0
    ? null
    : arrived.reduce((a, b) => (b.arrivedOn > a.arrivedOn ? b : a)).centsPerLb;
}

/** How long it lasts with so many bags more: "Two would run out on Jun 10". */
export function lastsWith(book: Book, o: OutlookInput, lot: LotTerms, bags: number): PlainDate | null {
  const onHandLb = book.onHand(lot.id, book.today);
  const use = greenAhead(book, o, lot.id, LOOK_WEEKS);
  if (onHandLb === null || use === null) return null;
  return greenPlan({
    today: book.today,
    onHandLb: onHandLb + lot.onItsWayLb + bags * lot.bagLb,
    usePerWeekLb: use,
    leadDays: lot.leadDays,
    safetyDays: lot.safetyDays,
    bagLb: lot.bagLb,
    coverWeeks: COVER_WEEKS,
    centsPerLb: cents(0),
  }).runsOutOn;
}

export interface GreenOrder {
  /** The last day to send it. */
  readonly by: PlainDate;
  readonly arrives: PlainDate;
  readonly supplierId: string | null;
  readonly lines: readonly {
    readonly lotId: string;
    readonly bags: number;
    readonly pounds: number;
    readonly cents: Cents;
  }[];
  readonly cents: Cents;
}
/** Lots of one importer go out in one order when their days lie this close together. */
const TOGETHER_DAYS = 3;

/** Every order of the weeks to come, one for each importer and time. A lot comes up again when its next bags run out. */
export function ordersAhead(
  book: Book,
  o: OutlookInput,
  lots: readonly LotTerms[],
  until: PlainDate,
): GreenOrder[] {
  const lines: { by: PlainDate; lot: LotTerms; bags: number; pounds: number; cents: Cents }[] = [];
  for (const lot of lots) {
    if (lot.isLast) continue;
    const onHandLb = book.onHand(lot.id, book.today);
    const use = onHandLb === null ? null : greenAhead(book, o, lot.id, LOOK_WEEKS);
    if (onHandLb === null || use === null) continue;
    let have = onHandLb + lot.onItsWayLb;
    for (let i = 0; i < 4; i++) {
      const plan = greenPlan({
        today: book.today,
        onHandLb: have,
        usePerWeekLb: use,
        leadDays: lot.leadDays,
        safetyDays: lot.safetyDays,
        bagLb: lot.bagLb,
        coverWeeks: COVER_WEEKS,
        centsPerLb: lastPrice(book, lot.id) ?? cents(0),
      });
      if (plan.orderBy === null) break;
      const by = plan.orderBy < book.today ? book.today : plan.orderBy;
      if (by > until) break;
      lines.push({
        by,
        lot,
        bags: Math.round(plan.suggestLb / lot.bagLb),
        pounds: plan.suggestLb,
        cents: plan.suggestCents,
      });
      have += plan.suggestLb;
    }
  }
  lines.sort((a, b) => (a.by < b.by ? -1 : a.by > b.by ? 1 : 0));
  const orders: { by: PlainDate; supplierId: string | null; lead: number; lines: typeof lines }[] = [];
  for (const line of lines) {
    const same = orders.find(
      (x) =>
        x.supplierId === line.lot.supplierId &&
        daysBetween(x.by, line.by) <= TOGETHER_DAYS &&
        !x.lines.some((l) => l.lot.id === line.lot.id),
    );
    if (same) same.lines.push(line);
    else
      orders.push({ by: line.by, supplierId: line.lot.supplierId, lead: line.lot.leadDays, lines: [line] });
  }
  return orders.map((x) => ({
    by: x.by,
    arrives: addDays(x.by, x.lead),
    supplierId: x.supplierId,
    lines: x.lines.map((l) => ({ lotId: l.lot.id, bags: l.bags, pounds: l.pounds, cents: l.cents })),
    cents: cents(x.lines.reduce((n, l) => n + l.cents, 0)),
  }));
}

/** Sales in each month of the last whole year against its average month (Web 16.13). */
export function monthsOfYear(book: Book): {
  readonly year: number;
  readonly months: readonly { readonly month: string; readonly bags: number }[];
  readonly average: number;
} | null {
  const year = Number(book.today.slice(0, 4)) - 1;
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  if (book.firstWeek === null || book.firstWeek > plainDate(`${year}-01-07`)) return null;
  const bags = months.map((month) => ({ month, bags: book.month(month).retailBags }));
  return { year, months: bags, average: bags.reduce((n, m) => n + m.bags, 0) / 12 };
}

/** Sales of the last thirteen weeks against the same weeks a year before: 0.2 is "a fifth more". */
export function growth(book: Book, weeks = 13): number | null {
  const now = book.weeks(weeks);
  if (now.length < weeks) return null;
  const before = now.map((w) => addDays(w.from, -364));
  if (book.firstWeek === null || (before[0] as PlainDate) < book.firstWeek) return null;
  const then = before.reduce((n, d) => n + book.week(d).sales, 0);
  return then > 0 ? now.reduce((n, w) => n + w.sales, 0) / then - 1 : null;
}

/** Sales, day by day of the week, as parts of a whole week. For what the bank gets on which day. */
export const cashShare = (book: Book): { readonly weekend: number } => {
  const weeks = book.completeWeeks(8);
  let all = 0;
  let late = 0;
  for (const w of weeks) {
    for (let i = 0; i < 7; i++) {
      const day = addDays(w.from, i);
      const sales = book.salesOn(day);
      if (sales === null) return { weekend: 0.64 };
      all += sales;
      if (i >= 4) late += sales;
    }
  }
  return { weekend: all > 0 ? late / all : 0.64 };
};
