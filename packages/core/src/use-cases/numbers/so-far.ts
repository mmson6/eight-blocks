import { PLACES, type SalesPlace } from "../../business/facts";
import { atLocal, localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { addDays, mondayOf, monthOf, type PlainDate } from "../../shared/plain-date";
import { connectionsOf } from "./connected-pages";
import { costsPage } from "./costs";
import type { OpenNumbers } from "./open";
import { bagsPage } from "./review";

// The week so far (roasters 6.1). The Monday review counts whole weeks. Here a Friday afternoon is compared with the last one, until the same
// minute, and what nobody can know before Monday says so.

/** What was sold on one day until a moment, place by place. A café's bag has no hour, so its day counts as a whole. */
export type SoldUntil = Readonly<Record<SalesPlace, Cents>>;

export interface SoFarPlace {
  readonly place: SalesPlace;
  /** null: nobody knows it yet. A register that is not connected comes with the numbers of Monday. */
  readonly cents: Cents | null;
}

const sum = (list: readonly number[]): Cents => cents(Math.round(list.reduce((a, b) => a + b, 0)));

export async function soFarPage(at: OpenNumbers) {
  const { book, tx, shop, today, now } = at;
  const monday = mondayOf(today);
  const connected = (await connectionsOf(at)).filter((c) => c.source !== "bank" && c.lastAt !== null);
  const speaks = (p: SalesPlace) => connected.filter((c) => (c.places as readonly string[]).includes(p));
  // The register that was asked longest ago says as of when all of them count.
  const asked = connected
    .flatMap((c) => (c.lastAt ? [c.lastAt] : []))
    .sort((a, b) => a.getTime() - b.getTime());
  const asOf = asked[0] ?? null;

  const places = PLACES.filter((p) => p === "eightblocks" || book.sellsAt(p) || speaks(p).length > 0);
  const of = (p: SalesPlace, from: PlainDate, until: PlainDate) =>
    until < from ? null : (book.numbers(from, until).places.find((x) => x.place === p) ?? null);
  /** We hear it by ourselves, or somebody has typed it for these days already. */
  const knows = (p: SalesPlace, from: PlainDate, until: PlainDate): boolean =>
    p === "eightblocks" || speaks(p).length > 0 || (of(p, from, until)?.how ?? "missing") !== "missing";
  const soldAt = (p: SalesPlace, from: PlainDate, until: PlainDate): number => of(p, from, until)?.sales ?? 0;

  const now_: SoFarPlace[] = places.map((place) => ({
    place,
    cents: knows(place, monday, today) ? cents(Math.round(soldAt(place, monday, today))) : null,
  }));
  const known = now_.filter((p): p is SoFarPlace & { cents: Cents } => p.cents !== null);

  // The week before, until the same minute. A register is compared until the minute at which it was asked.
  const lastMonday = addDays(monday, -7);
  const sameDay = addDays(today, -7);
  const until = (moment: Date): Date =>
    atLocal(sameDay, localTime(moment, shop.timeZone).minutes, shop.timeZone);
  const theDay = await tx.numbers.soldUntil(shop.id, sameDay, {
    here: until(now),
    own: until(asOf && localTime(asOf, shop.timeZone).day === today ? asOf : now),
  });
  const typed = (p: SalesPlace) => of(p, lastMonday, sameDay)?.how === "typed";
  const before = known.map((p) => {
    const days = sameDay > lastMonday ? soldAt(p.place, lastMonday, addDays(sameDay, -1)) : 0;
    // A typed week has no hours in it. Then nobody can compare.
    return knows(p.place, lastMonday, sameDay) && !typed(p.place) ? days + theDay[p.place] : null;
  });
  const [trouble = null] = connected.flatMap((c) =>
    c.trouble && c.source !== "bank" ? [{ source: c.source, ...c.trouble }] : [],
  );
  // As long as a store does not let us in, its sales are missing, and every week would be a bad one.
  const comparable = trouble === null && before.every((b) => b !== null) && before.some((b) => (b ?? 0) > 0);

  const review = book.firstWeek !== null && book.firstWeek <= book.lastWeek ? book.week(book.lastWeek) : null;
  const drinks = book.numbers(monday, today).drinks.sales;
  const costs = at.desk.expenses.length > 0 ? costsOf(at) : null;
  const bank = await at.bank();
  const left = bagsPage(at).coffees.flatMap((c) => c.ways.map((w) => w.left));
  return {
    today,
    since: monday,
    /** A shop that has told us nothing of its own yet sees what is sold here, and where it begins. */
    isStarted: book.hasOwnNumbers,
    cents: sum(known.map((p) => p.cents)),
    more: comparable ? cents(sum(known.map((p) => p.cents)) - sum(before.map((b) => b ?? 0))) : null,
    asOf,
    trouble,
    places: now_,
    drinks: drinks > 0 ? drinks : null,
    days: Array.from({ length: 7 }, (_, i) => {
      const on = addDays(monday, i);
      const all = (day: PlainDate): Cents => sum(known.map((p) => soldAt(p.place, day, day)));
      return { on, cents: on > today ? null : all(on), before: all(addDays(on, -7)) };
    }),
    lastWeek: review && {
      monday: book.lastWeek,
      /** null: a number is missing. */
      kept: review.missing.length === 0 ? review.kept : null,
    },
    lowest: bank && { on: bank.plan.lowest.on, cents: bank.plan.lowest.balance },
    costs,
    bags: left.length > 0 ? { from: cents(Math.min(...left)), until: cents(Math.max(...left)) } : null,
  };
}

/** What was paid this month. On the first days nothing has been paid yet. */
function costsOf(at: OpenNumbers): { readonly month: string; readonly cents: Cents } {
  const month = monthOf(at.today);
  const isPaid = at.desk.expenses.some((e) => monthOf(e.paidOn) === month && e.paidOn <= at.today);
  return { month, cents: isPaid ? cents(costsPage(at, month).total) : cents(0) };
}
