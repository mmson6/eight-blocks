import { type Cents, cents } from "../shared/money";
import { addDays, type PlainDate } from "../shared/plain-date";
import type { Book } from "./book";
import { priceChange } from "./kept";
import type { GreenOrder, LotAhead } from "./outlook";
import type { People } from "./people";
import { type Guess, howExact, type Usual } from "./review";
import type { Step, StepKind } from "./steps";

// What an owner could do this week, and what it is worth. `threeThings` picks from this list. When each one is found:
// docs/NUMBERS.md, part 4.

/** What a page or an email needs to say it. Only ids, days, counts and amounts: the words are made there. */
export interface StepDetails {
  readonly order_green: {
    readonly supplierId: string | null;
    readonly lots: readonly { readonly lotId: string; readonly bags: number }[];
    readonly runsOutOn: PlainDate | null;
    readonly leadDays: number;
    readonly cents: Cents;
  };
  readonly sales_tax: {
    readonly from: PlainDate;
    readonly until: PlainDate;
    readonly cents: Cents;
    readonly gaps: number;
  };
  readonly income_tax: { readonly from: PlainDate; readonly until: PlainDate; readonly cents: Cents };
  readonly tax_rate: { readonly town: string; readonly rateBps: number; readonly from: PlainDate };
  readonly license: Record<never, never>;
  readonly page_date: {
    readonly coffeeId: string;
    readonly pageSays: PlainDate | null;
    readonly endsOn: PlainDate;
  };
  readonly cash_tight: { readonly on: PlainDate; readonly cents: Cents; readonly floor: Cents };
  readonly renewal: {
    readonly costId: string;
    readonly name: string;
    readonly cents: Cents;
    readonly on: PlainDate;
  };
  readonly season: { readonly what: string; readonly on: PlainDate };
  readonly batch_loss: {
    readonly coffeeId: string;
    readonly on: PlainDate;
    readonly lossBps: number;
    readonly usualBps: number;
  };
  readonly problem_pattern: { readonly problem: string; readonly count: number };
  readonly quiet_regulars: { readonly count: number };
  readonly raise_price: {
    readonly coffeeId: string;
    readonly shareBps: number;
    /** Of a hundred bags. */
    readonly canLose: number | null;
  };
  readonly menu_order: { readonly coffeeIds: readonly string[] };
  readonly two_pound: { readonly coffeeId: string; readonly hasSize: boolean };
  readonly coffee_set: { readonly share: number };
  readonly bill_jumped: {
    readonly costId: string;
    readonly name: string;
    readonly cents: Cents;
    readonly usual: Cents;
    readonly on: PlainDate;
  };
  readonly make_it_exact: { readonly guess: Guess; readonly coffeeId: string | null };
}
export type FoundStep = {
  [K in StepKind]: Step & { readonly kind: K; readonly detail: StepDetails[K] };
}[StepKind];

export interface StepFacts {
  readonly orders: readonly GreenOrder[];
  readonly lots: readonly LotAhead[];
  readonly leadDays: (lotId: string) => number;
  readonly salesTax: {
    readonly from: PlainDate;
    readonly until: PlainDate;
    readonly due: PlainDate;
    readonly cents: Cents;
    readonly gaps: number;
  } | null;
  readonly incomeTax: {
    readonly from: PlainDate;
    readonly until: PlainDate;
    readonly due: PlainDate;
    readonly cents: Cents;
  } | null;
  readonly taxRate: { readonly town: string; readonly rateBps: number; readonly from: PlainDate } | null;
  readonly licenseEndsOn: PlainDate | null;
  /** "On the page until", by coffee. */
  readonly pageUntil: ReadonlyMap<string, PlainDate>;
  readonly bank: { readonly tightOn: PlainDate; readonly cents: Cents; readonly floor: Cents } | null;
  readonly renewals: readonly {
    readonly id: string;
    readonly name: string;
    readonly cents: Cents;
    readonly on: PlainDate;
  }[];
  readonly seasons: readonly { readonly what: string; readonly on: PlainDate }[];
  /** Batches of last week that lost more than usual, without a word why. */
  readonly oddBatches: readonly {
    readonly coffeeId: string;
    readonly on: PlainDate;
    readonly lossBps: number;
    readonly usualBps: number;
    readonly shortLb: number;
  }[];
  /** The shop's own mistakes of the last six months. */
  readonly mistakes: readonly { readonly problem: string; readonly count: number; readonly cents: Cents }[];
  readonly people: People | null;
  readonly usual: Usual | null;
  /** Coffees on the page, in its order. */
  readonly page: readonly string[];
  /** The last day on which the price of a coffee changed. */
  readonly priceChangedOn: ReadonlyMap<string, PlainDate>;
  readonly hasSet: boolean;
  readonly bills: readonly {
    readonly id: string;
    readonly name: string;
    readonly cents: Cents;
    readonly usual: Cents;
    readonly on: PlainDate;
  }[];
  readonly startedOn: PlainDate | null;
  readonly hasBills: boolean;
}

const SMALL = 600;
/** A coffee whose green ends soon is no coffee to push. */
const ENDS_SOON_DAYS = 28;
/** A date of the season is said so long before (Web 16.13). */
const SEASON_NOTICE_DAYS = 14;

export function findSteps(book: Book, f: StepFacts): FoundStep[] {
  const { today } = book;
  const steps: FoundStep[] = [];
  const within = (day: PlainDate, days: number) => day <= addDays(today, days);
  const weekly = (coffeeId: string): number => {
    const weeks = book.completeWeeks(8);
    if (weeks.length === 0) return 0;
    return (
      weeks.reduce((n, w) => n + (w.coffees.find((c) => c.coffeeId === coffeeId)?.bags ?? 0), 0) /
      weeks.length
    );
  };

  // ---- with a date
  for (const o of f.orders.filter((x) => within(x.by, 21)).slice(0, 3)) {
    const first = f.lots.find((l) => l.lotId === o.lines[0]?.lotId);
    steps.push({
      kind: "order_green",
      about: o.supplierId ?? o.lines[0]?.lotId ?? "",
      due: o.by,
      worthCents: null,
      detail: {
        supplierId: o.supplierId,
        lots: o.lines.map((l) => ({ lotId: l.lotId, bags: l.bags })),
        runsOutOn: first?.runsOutOn ?? null,
        leadDays: f.leadDays(o.lines[0]?.lotId ?? ""),
        cents: o.cents,
      },
    });
  }
  if (f.salesTax && within(f.salesTax.due, 10)) {
    const { due, ...detail } = f.salesTax;
    steps.push({ kind: "sales_tax", about: detail.from, due, worthCents: null, detail });
  }
  if (f.incomeTax && within(f.incomeTax.due, 10)) {
    const { due, ...detail } = f.incomeTax;
    steps.push({ kind: "income_tax", about: detail.from, due, worthCents: null, detail });
  }
  if (f.taxRate && f.taxRate.from > today && within(f.taxRate.from, 21)) {
    steps.push({
      kind: "tax_rate",
      about: f.taxRate.from,
      due: f.taxRate.from,
      worthCents: null,
      detail: f.taxRate,
    });
  }
  if (f.licenseEndsOn && within(f.licenseEndsOn, 30)) {
    steps.push({ kind: "license", about: "", due: f.licenseEndsOn, worthCents: null, detail: {} });
  }
  for (const lot of f.lots) {
    if (!lot.isLast || !lot.runsOutOn) continue;
    for (const c of book.facts.coffees) {
      if (!c.onSale || !c.madeOf.some((m) => m.lotId === lot.lotId)) continue;
      const pageSays = f.pageUntil.get(c.id) ?? null;
      if (pageSays !== null && pageSays <= lot.runsOutOn) continue;
      steps.push({
        kind: "page_date",
        about: c.id,
        due: lot.runsOutOn,
        worthCents: null,
        detail: { coffeeId: c.id, pageSays, endsOn: lot.runsOutOn },
      });
    }
  }
  if (f.bank && within(f.bank.tightOn, 28)) {
    steps.push({
      kind: "cash_tight",
      about: "",
      due: f.bank.tightOn,
      worthCents: null,
      detail: { on: f.bank.tightOn, cents: f.bank.cents, floor: f.bank.floor },
    });
  }
  for (const r of f.renewals) {
    if (r.cents < 50_000 || !within(r.on, 60)) continue;
    // Its day is a month before the bill, while one can still change.
    const due = addDays(r.on, -30) < today ? r.on : addDays(r.on, -30);
    steps.push({
      kind: "renewal",
      about: r.id,
      due,
      worthCents: null,
      detail: { costId: r.id, name: r.name, cents: r.cents, on: r.on },
    });
  }
  for (const s of f.seasons) {
    if (s.on < today || !within(s.on, SEASON_NOTICE_DAYS)) continue;
    steps.push({ kind: "season", about: s.what, due: s.on, worthCents: null, detail: s });
  }

  // ---- tips
  for (const b of f.oddBatches) {
    const price = book.coffee(b.coffeeId)?.sizes.find((s) => s.grams <= SMALL);
    const perLb = price ? (price.price * 453.592) / price.grams : 0;
    steps.push({
      kind: "batch_loss",
      about: `${b.coffeeId} ${b.on}`,
      due: null,
      worthCents: cents(Math.round(b.shortLb * perLb)),
      detail: { coffeeId: b.coffeeId, on: b.on, lossBps: b.lossBps, usualBps: b.usualBps },
    });
  }
  for (const m of f.mistakes) {
    if (m.count < 3) continue;
    steps.push({
      kind: "problem_pattern",
      about: m.problem,
      due: null,
      worthCents: cents(Math.round(m.cents / 6)),
      detail: { problem: m.problem, count: m.count },
    });
  }
  const quiet = f.people?.quiet ?? [];
  if (quiet.length >= 3 && f.usual) {
    const bags = quiet.reduce((n, q) => n + q.bagsAMonth, 0);
    steps.push({
      kind: "quiet_regulars",
      about: "",
      due: null,
      worthCents: cents(Math.round(bags * f.usual.leftPerBag)),
      detail: { count: quiet.length },
    });
  }

  const ends = (id: string): boolean =>
    f.lots.some(
      (l) =>
        l.isLast &&
        l.days <= ENDS_SOON_DAYS &&
        (book.coffee(id)?.madeOf.some((m) => m.lotId === l.lotId) ?? false),
    );
  const shelf = f.page.flatMap((id) => {
    const bag = book.bagAt(id, { place: "counter" });
    const coffee = book.coffee(id);
    return bag && coffee && coffee.parts.length === 0 ? [{ id, bag, coffee }] : [];
  });
  if (shelf.length >= 3) {
    const byShare = [...shelf].sort((a, b) => a.bag.leftBps - b.bag.leftBps);
    const middle = byShare[Math.floor(byShare.length / 2)]?.bag.leftBps ?? 0;
    const least = byShare[0] as (typeof shelf)[number];
    const changed = f.priceChangedOn.get(least.id);
    const settled = changed === undefined || changed <= addDays(today, -56);
    if (middle - least.bag.leftBps >= 500 && settled) {
      const dearer = book.bagAt(least.id, { place: "counter", price: cents(least.bag.price + 100) });
      steps.push({
        kind: "raise_price",
        about: least.id,
        due: null,
        worthCents: cents(Math.round(weekly(least.id) * 4.35 * ((dearer?.left ?? 0) - least.bag.left))),
        detail: {
          coffeeId: least.id,
          shareBps: least.bag.leftBps,
          canLose: dearer ? priceChange(least.bag.left, dearer.left, 100).canLose : null,
        },
      });
    }
    const best = [...shelf]
      .filter((s) => !ends(s.id))
      .sort((a, b) => b.bag.left - a.bag.left)
      .slice(0, 2)
      .map((s) => s.id);
    if (best.length === 2 && !best.every((id) => f.page.slice(0, 2).includes(id))) {
      steps.push({ kind: "menu_order", about: "", due: null, worthCents: null, detail: { coffeeIds: best } });
    }
  }

  const recent = book.completeWeeks(13);
  if (recent.length >= 8) {
    const since = recent[0]?.from ?? today;
    const share = (id: string, place: "website" | "eightblocks") => {
      const rows = book.facts.sold.filter((r) => r.coffeeId === id && r.place === place && r.on >= since);
      const all = rows.reduce((n, r) => n + r.bags, 0);
      return {
        all,
        big: rows.reduce((n, r) => n + ((r.grams ?? 0) > SMALL ? r.bags : 0), 0) / Math.max(1, all),
      };
    };
    for (const { id, coffee, bag } of shelf) {
      if (ends(id)) continue;
      const big = coffee.sizes.find((s) => s.grams > SMALL && s.grams < 1500 && s.onSale);
      if (!big && weekly(id) >= 10) {
        steps.push({
          kind: "two_pound",
          about: id,
          due: null,
          worthCents: null,
          detail: { coffeeId: id, hasSize: false },
        });
      } else if (big) {
        const web = share(id, "website");
        const here = share(id, "eightblocks");
        if (web.all < 16 || here.all < 8 || web.big < 0.125 || here.big >= 0.05) continue;
        const left = book.bagAt(id, { place: "eightblocks", grams: big.grams });
        const month = (here.all / recent.length) * 4.35 * web.big;
        steps.push({
          kind: "two_pound",
          about: id,
          due: null,
          worthCents: left ? cents(Math.round(month * (left.left - bag.left))) : null,
          detail: { coffeeId: id, hasSize: true },
        });
      }
    }
  }
  if (!f.hasSet && f.people) {
    const at = (weeks: number) => {
      const points = f.people?.curves.flatMap((c) => c.points[weeks] ?? []) ?? [];
      return points.length === 0 ? null : points.reduce((n, p) => n + p, 0) / points.length;
    };
    const share = at(3);
    if (share !== null && share < 50) {
      steps.push({
        kind: "coffee_set",
        about: "",
        due: null,
        worthCents: null,
        detail: { share: Math.round(share) },
      });
    }
  }
  for (const b of f.bills) {
    const over = b.cents - b.usual;
    if (over < 2000 || over * 10 < b.usual || b.on < addDays(today, -45)) continue;
    steps.push({
      kind: "bill_jumped",
      about: `${b.id} ${b.on}`,
      due: null,
      worthCents: cents(over),
      detail: { costId: b.id, name: b.name, cents: b.cents, usual: b.usual, on: b.on },
    });
  }
  if (f.startedOn && f.startedOn > addDays(today, -56) && book.firstWeek !== null) {
    const now = book.week(book.lastWeek);
    const { guesses } = howExact(book, now, { hasBills: f.hasBills });
    const guess = guesses[0];
    if (guess) {
      const guessed = book.facts.coffees.filter((c) => c.onSale && c.lossFrom === "usual");
      const most = guessed.sort((a, b) => weekly(b.id) - weekly(a.id))[0];
      steps.push({
        kind: "make_it_exact",
        about: guess,
        due: null,
        worthCents: null,
        detail: { guess, coffeeId: guess === "loss" ? (most?.id ?? null) : null },
      });
    }
  }
  return steps;
}
