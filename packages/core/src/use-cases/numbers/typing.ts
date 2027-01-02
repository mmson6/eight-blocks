import type { OwnPlace } from "../../business/facts";
import { STEPS, type StepKind } from "../../business/steps";
import { atLocal } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import {
  addDays,
  addMonths,
  firstOfMonth,
  mondayOf,
  monthOf,
  type PlainDate,
  weekday,
} from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import type { Member } from "../orders/shop";
import { asPerson } from "../shop/coffees";
import type { NoteAbout, NumbersSetting } from "./desk";
import { type NumbersDeps, type OpenNumbers, openNumbers } from "./open";
import { beginsOn, changeRegular, keepsPast } from "./regular-costs";
import { checkDay } from "./review";
import { type FirstCost, looksLikeASlip, usualAt } from "./setup";

// What an owner types: at the start, on Monday, and when something changes. The database lets in only owners and
// managers, and staff where something is weighed or counted.

/** Opens the numbers for somebody who changes them, in one transaction. */
export const changing =
  ({ unit, clock }: NumbersDeps) =>
  <T>(m: Member, work: (at: OpenNumbers) => Promise<T>): Promise<T> =>
    unit.run(asPerson(m), async (tx) => work(await openNumbers(tx, m.shopId, clock.now())));
/** The same for a page on which something can be changed. */
export const looking =
  ({ unit, clock }: NumbersDeps) =>
  <T>(m: Member, work: (at: OpenNumbers) => Promise<T>): Promise<T> =>
    unit.look(asPerson(m), async (tx) => work(await openNumbers(tx, m.shopId, clock.now())));

export interface WeekTyped {
  readonly week: PlainDate;
  /** Left out: not touched. Null: nobody knows it yet, so nothing is saved. */
  readonly places: Readonly<Partial<Record<OwnPlace, Cents | null>>>;
  readonly drinks?: Cents | null;
  readonly goods?: Cents | null;
  readonly balance?: Cents | null;
  readonly note?: string | null;
  readonly notSoldLb?: number | null;
  readonly sellsDrinks?: boolean;
  readonly drinksCostBps?: number;
  /** "Yes, that is right." */
  readonly sure?: boolean;
}

export interface BeansTyped {
  readonly coffees: readonly {
    readonly id: string;
    readonly lossBps?: number;
    readonly centsPerLb?: Cents;
  }[];
  readonly lots: readonly { readonly id: string; readonly centsPerLb: Cents }[];
  readonly packaging: readonly { readonly grams: number; readonly cents: Cents }[];
}

const WEEKS_BACK = 26;

export function makeNumbersTyping(deps: NumbersDeps) {
  const change = changing(deps);
  /** The form for the state asks for every day of its period, so a shop that files once a year types further back. */
  const isTooOld = async (at: OpenNumbers, day: PlainDate, usual: PlainDate): Promise<boolean> => {
    if (day >= usual) return false;
    const tax = await at.salesTax();
    return tax === null || day < mondayOf(tax.from);
  };
  const checkWeek = async (at: OpenNumbers, week: PlainDate) => {
    const isWeek = mondayOf(week) === week && week <= at.book.lastWeek;
    if (!isWeek || (await isTooOld(at, week, addDays(at.book.lastWeek, -7 * WEEKS_BACK))))
      throw new Refused("invalid_request", { field: "week" });
  };

  return {
    /** "Start". From now on there is something to fill. */
    begin: (m: Member): Promise<void> =>
      deps.unit.run(asPerson(m), (tx) => tx.numbers.start(m.shopId, deps.clock.now())),

    /** What a pound costs, what the roaster takes, what a bag costs (Web 18.2). */
    beans: (m: Member, typed: BeansTyped): Promise<void> =>
      change(m, async (at) => {
        const { tx, book, desk, today, now } = at;
        await tx.numbers.start(m.shopId, now);
        for (const c of typed.coffees) {
          const coffee = book.coffee(c.id);
          if (!coffee || coffee.parts.length > 0) throw new NotFound("coffee");
          // A usual number that nobody touched stays a guess.
          if (c.lossBps !== undefined && c.lossBps !== coffee.lossBps) {
            await tx.numbers.loss(m.shopId, c.id, c.lossBps, "typed", now);
          }
          if (c.centsPerLb === undefined) continue;
          let [lot] = coffee.madeOf;
          if (coffee.madeOf.length > 1) throw new Refused("invalid_request", { field: "blend" });
          if (!lot) {
            const same = desk.lots.find(
              (l) => !l.closed && l.name.toLowerCase() === coffee.name.toLowerCase(),
            );
            const lotId = same?.id ?? (await tx.numbers.saveLot(m.shopId, newLot(coffee.name), now));
            await tx.numbers.madeOf(m.shopId, c.id, [{ lotId, shareBps: 10_000 }]);
            lot = { lotId, shareBps: 10_000 };
          }
          if (book.greenPrice(lot.lotId, today) !== c.centsPerLb) {
            await tx.numbers.price(m.shopId, lot.lotId, c.centsPerLb, today, m.userId, now);
          }
        }
        for (const l of typed.lots) {
          if (!desk.lots.some((x) => x.id === l.id)) throw new NotFound("lot");
          if (book.greenPrice(l.id, today) === l.centsPerLb) continue;
          await tx.numbers.price(m.shopId, l.id, l.centsPerLb, today, m.userId, now);
        }
        for (const p of typed.packaging) {
          for (const c of book.facts.coffees) {
            for (const s of c.sizes) {
              if (s.grams !== p.grams || s.packaging === p.cents) continue;
              await tx.numbers.packaging(m.shopId, s.id, p.cents, now);
            }
          }
        }
      }),

    /** "60% Brazil, 40% Sumatra". A part without an id is a green coffee that we do not know yet. */
    blend: (
      m: Member,
      coffeeId: string,
      parts: readonly { readonly lotId: string | null; readonly name: string; readonly percent: number }[],
    ): Promise<void> =>
      change(m, async (at) => {
        const { tx, book, desk, now } = at;
        const coffee = book.coffee(coffeeId);
        if (!coffee || coffee.parts.length > 0) throw new NotFound("coffee");
        if (parts.length === 0 || parts.reduce((n, p) => n + p.percent, 0) !== 100)
          throw new Refused("invalid_request", { field: "percent" });
        const made: { lotId: string; shareBps: number }[] = [];
        for (const p of parts) {
          const name = p.name.trim();
          const known = p.lotId
            ? desk.lots.find((l) => l.id === p.lotId)
            : desk.lots.find((l) => !l.closed && l.name.toLowerCase() === name.toLowerCase());
          if (p.lotId && !known) throw new NotFound("lot");
          if (!known && name === "") throw new Refused("invalid_request", { field: "name" });
          const lotId = known?.id ?? (await tx.numbers.saveLot(m.shopId, newLot(name), now));
          if (made.some((x) => x.lotId === lotId)) throw new Refused("invalid_request", { field: "twice" });
          made.push({ lotId, shareBps: Math.round(p.percent * 100) });
        }
        await tx.numbers.madeOf(m.shopId, coffeeId, made);
      }),

    /** Rent, wages, power (Web 18.3). What is changed here counts from today on. A row that was emptied had its last day yesterday. */
    shopCosts: (
      m: Member,
      rows: readonly {
        readonly category: FirstCost;
        readonly cents: Cents | null;
        readonly every: "week" | "month" | "quarter" | "year";
      }[],
    ): Promise<void> =>
      change(m, async (at) => {
        const { tx, desk, today, now } = at;
        await tx.numbers.start(m.shopId, now);
        for (const row of rows) {
          const mine = desk.regular.filter(
            (r) => r.category === row.category && (r.endedOn === null || r.endedOn >= today),
          );
          if (mine.length > 1) continue;
          const [old] = mine;
          const { every } = row;
          if (!row.cents) {
            if (!old) continue;
            const isUsed = keepsPast(old, today) || desk.expenses.some((e) => e.regularId === old.id);
            if (isUsed) await tx.numbers.saveRegular(m.shopId, { ...old, endedOn: addDays(today, -1) }, now);
            else await tx.numbers.forgetRegular(m.shopId, old.id);
            continue;
          }
          const said = { category: row.category, amount: row.cents, every, endedOn: null };
          if (!old) {
            const first = { ...said, name: COST_NAME[row.category], nextOn: firstDue(every, today) };
            const startsOn = beginsOn(desk.regular, row.category, today);
            await tx.numbers.saveRegular(m.shopId, { ...first, id: null, startsOn }, now);
          } else if (old.amount !== row.cents || old.every !== every) {
            const nextOn = old.every === every ? old.nextOn : firstDue(every, today);
            const other = { ...said, name: old.name, nextOn };
            await changeRegular(tx, m.shopId, old, other, { from: today, today, now });
          }
        }
      }),

    /** The numbers of one week (Web 18.4, 18.8, 18.12). Twice or half of what is usual: we ask once. */
    week: (m: Member, t: WeekTyped): Promise<void> =>
      change(m, async (at) => {
        const { tx, book, desk, today, now } = at;
        await checkWeek(at, t.week);
        const until = addDays(t.week, 6);
        // The file of a place knows more. Nobody counts a week twice.
        const isCovered = (place: OwnPlace) =>
          book.facts.covered.some((c) => c.place === place && c.from <= until && c.until >= t.week);
        const typed = (Object.entries(t.places) as [OwnPlace, Cents | null][]).flatMap(([place, amount]) =>
          amount === null || isCovered(place) ? [] : [{ place, amount }],
        );
        const odd = looksOdd(at, t.week, typed);
        if (odd.length > 0 && !t.sure) throw new Refused("are_you_sure", { odd });

        await tx.numbers.start(m.shopId, now);
        const isKnown = book.otherFromFiles("drinks_and_food", t.week, until) !== null;
        const totals = [
          ...typed.map((x) => ({ ...x, what: "coffee" as const })),
          { place: "counter" as const, what: "drinks_and_food" as const, amount: isKnown ? null : t.drinks },
          { place: "counter" as const, what: "goods" as const, amount: t.goods },
        ];
        for (const { place, what, amount } of totals) {
          if (amount === null || amount === undefined) continue;
          await tx.numbers.total(m.shopId, { place, what, from: t.week, until, amount }, m.userId, now);
        }
        const drinks = {
          ...(t.sellsDrinks === undefined ? {} : { sellsDrinks: t.sellsDrinks }),
          ...(t.drinksCostBps === undefined ? {} : { drinksCostBps: t.drinksCostBps }),
        };
        if (Object.keys(drinks).length > 0) await tx.numbers.setting(m.shopId, drinks, now);
        if (t.balance !== undefined && t.balance !== null)
          await tx.numbers.balance(m.shopId, today, t.balance, m.userId);
        await noteOf(at, m, { from: t.week, until, body: t.note?.trim() });
        if (t.notSoldLb) {
          const on = until < today ? until : today;
          const lost = { on, coffeeId: null, pounds: t.notSoldLb, because: "other" as const };
          await tx.numbers.notSold(m.shopId, lost, m.userId, now);
        }
        if (book.firstWeek === null || !desk.setting.startDone)
          await tx.numbers.setting(m.shopId, { startDone: true }, now);
      }),

    /** "We sold nothing there" and "We were closed": a zero is a number, too (Web 17.5, 18.11). */
    soldNothing: (
      m: Member,
      o:
        | { readonly place: OwnPlace; readonly days: readonly PlainDate[] }
        | { readonly place: OwnPlace; readonly week: PlainDate },
    ): Promise<void> =>
      change(m, async (at) => {
        const { tx, today, now } = at;
        const ranges =
          "week" in o
            ? [{ from: o.week, until: addDays(o.week, 6) }]
            : o.days.map((d) => ({ from: d, until: d }));
        for (const r of ranges) {
          if (r.until >= today || (await isTooOld(at, r.from, addDays(today, -400))))
            throw new Refused("invalid_request", { field: "days" });
          await tx.numbers.total(
            m.shopId,
            { place: o.place, what: "coffee", ...r, amount: cents(0) },
            m.userId,
            now,
          );
        }
      }),

    /** What a sale costs at their own places (Web 18.6). */
    rates: (
      m: Member,
      r: {
        readonly counter: { readonly rateBps: number; readonly fixed: Cents };
        readonly website: { readonly rateBps: number; readonly fixed: Cents };
        readonly box: Cents;
        readonly freePostage: Cents;
        readonly wholesale?: {
          readonly centsPerLb: Cents | null;
          readonly bagLb: number;
          readonly bagCents: Cents | null;
        };
      },
    ): Promise<void> =>
      change(m, async ({ tx, now }) => {
        const none = { box: cents(0), freePostage: cents(0) };
        await tx.numbers.rate(m.shopId, "counter", { ...r.counter, ...none }, now);
        await tx.numbers.rate(
          m.shopId,
          "website",
          { ...r.website, box: r.box, freePostage: r.freePostage },
          now,
        );
        if (!r.wholesale) return;
        const { centsPerLb, bagLb, bagCents } = r.wholesale;
        await tx.numbers.setting(
          m.shopId,
          { wholesaleLb: centsPerLb, wholesaleBagLb: bagLb, wholesaleBag: bagCents },
          now,
        );
      }),

    /** The floor for the bank, the part for income tax, how often the state wants a return. */
    setting: (
      m: Member,
      set: Partial<Pick<NumbersSetting, "cashFloor" | "incomeTaxBps" | "salesTaxEvery" | "startDone">>,
    ): Promise<void> => change(m, ({ tx, now }) => tx.numbers.setting(m.shopId, set, now)),

    /** What is in the bank this morning (Web 16.11, 18.8). */
    balance: (m: Member, amount: Cents): Promise<void> =>
      change(m, ({ tx, today }) => tx.numbers.balance(m.shopId, today, amount, m.userId)),

    /**
     * "Let us look until tonight". Without it nobody of us can open these numbers. Late in the evening it is the next
     * one, and never longer than a day.
     */
    letLook: (m: Member, yes: boolean): Promise<{ readonly until: Date | null }> =>
      change(m, async ({ tx, today, now, shop }) => {
        await tx.numbers.shutOut(m.shopId, now);
        if (!yes) return { until: null };
        const tonight = atLocal(today, 21 * 60, shop.timeZone);
        const until =
          tonight.getTime() - now.getTime() >= 60 * 60_000
            ? tonight
            : new Date(now.getTime() + 24 * 3_600_000);
        await tx.numbers.allow(m.shopId, m.userId, until);
        await tx.outbox.add({
          kind: "email",
          email: "you_let_us_look",
          about: { shopId: m.shopId, userId: m.userId, until: until.toISOString() },
        });
        await tx.outbox.add({
          kind: "alarm",
          about: { what: "to_check", of: "numbers", id: m.shopId, until: until.toISOString() },
        });
        return { until };
      }),

    // ---- the review

    saveNote: (
      m: Member,
      n: {
        readonly id: string | null;
        readonly on: PlainDate;
        readonly about: NoteAbout;
        readonly body: string;
        readonly everyYear: boolean;
      },
    ): Promise<{ readonly id: string }> =>
      change(m, async ({ tx, today, now }) => ({
        id: await tx.numbers.saveNote(
          m.shopId,
          { ...n, on: checkDay(n.on, today), body: n.body.trim() },
          m.userId,
          now,
        ),
      })),
    deleteNote: (m: Member, id: string): Promise<void> =>
      change(m, ({ tx }) => tx.numbers.forgetNote(m.shopId, id)),

    /** Null ends it. */
    goal: (m: Member, goal: { readonly amount: Cents; readonly by: PlainDate } | null): Promise<void> =>
      change(m, ({ tx, today, now }) => {
        if (goal && (goal.by <= today || goal.by > addMonths(today, 36)))
          throw new Refused("invalid_request", { field: "by" });
        return tx.numbers.setGoal(m.shopId, goal, now);
      }),

    monthNote: (
      m: Member,
      month: string,
      note: { readonly wentWell: string | null; readonly toChange: string | null },
    ): Promise<void> =>
      change(m, ({ tx, today, now }) => {
        if (firstOfMonth(month) > today) throw new Refused("invalid_request", { field: "month" });
        return tx.numbers.monthNote(m.shopId, month, note, now);
      }),

    /** "I did it", "Not now", "Remind me in June", and taking it back. */
    step: (
      m: Member,
      o: {
        readonly kind: StepKind;
        readonly about: string;
        readonly answer: "done" | "not_now" | null;
        readonly showAgainOn?: PlainDate | null;
      },
    ): Promise<void> =>
      change(m, async (at) => {
        const { tx, book, today, now } = at;
        const found = (await at.steps()).find((s) => s.kind === o.kind && s.about === o.about);
        const again = o.showAgainOn ?? null;
        if (again !== null && (again <= today || again > addMonths(today, 13)))
          throw new Refused("invalid_request", { field: "showAgainOn" });
        // A tip that is gone needs no answer. Only the one about a bill can also be answered on its own page.
        if (!found && o.answer !== null && !STEPS[o.kind]) throw new NotFound("step");
        await tx.numbers.answerStep(
          m.shopId,
          { kind: o.kind, about: o.about, week: book.lastWeek, due: found?.due ?? null },
          o.answer ? { as: o.answer, showAgainOn: again } : null,
          now,
        );
      }),
  };
}

const COST_NAME: Readonly<Record<FirstCost, string>> = {
  rent: "Rent",
  wages: "Wages",
  power_gas: "Power and gas",
  insurance: "Insurance",
  software: "Website and software",
  phone_internet: "Phone and internet",
  accountant: "Accountant",
  other: "Everything else",
};

/** Until somebody says better: rent on the first, wages on Friday, a yearly bill a year from this month. */
export function firstDue(every: "week" | "month" | "quarter" | "year", today: PlainDate): PlainDate {
  const next = addMonths(firstOfMonth(monthOf(today)), 1);
  if (every === "month") return next;
  if (every === "quarter") return addMonths(next, 2);
  if (every === "year") return addMonths(next, 11);
  return addDays(today, (5 - weekday(today) + 7) % 7 || 7);
}

export const newLot = (name: string) => ({
  id: null,
  supplierId: null,
  name: name.trim().slice(0, 120),
  code: null,
  harvest: null,
  bagLb: 132,
  safetyDays: 7,
  isLast: false,
  closed: false,
});

/** What is far from a usual week, and was not typed like that before. */
const looksOdd = (
  at: OpenNumbers,
  week: PlainDate,
  typed: readonly { readonly place: OwnPlace; readonly amount: Cents }[],
) => {
  const usual = usualAt(at, week);
  return typed.flatMap(({ place, amount }) => {
    const before = usual.get(place);
    const same = at.desk.typed.find((x) => x.place === place && x.what === "coffee" && x.from === week);
    return before && same?.amount !== amount && looksLikeASlip(amount, before)
      ? [{ place, typed: amount, usual: before }]
      : [];
  });
};

/** One note for a week. Another text takes the place of the first one. */
async function noteOf(
  { tx, desk, now }: OpenNumbers,
  m: Member,
  note: { readonly from: PlainDate; readonly until: PlainDate; readonly body: string | undefined },
): Promise<void> {
  const old = desk.notes.find((n) => n.on >= note.from && n.on <= note.until);
  if (!note.body || note.body === old?.body) return;
  const { id, on, about, everyYear } = old ?? { id: null, on: note.until, about: "other", everyYear: false };
  await tx.numbers.saveNote(m.shopId, { id, on, about, body: note.body, everyYear }, m.userId, now);
}
