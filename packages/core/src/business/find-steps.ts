import { SEASON_NOTICE_DAYS } from "../shared/limits";
import { type Cents, cents } from "../shared/money";
import { addDays, type PlainDate } from "../shared/plain-date";
import type { Book } from "./book";
import type { OwnPlace } from "./facts";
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
    readonly gaps: readonly { readonly place: OwnPlace; readonly days: number }[];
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
    readonly gaps: StepDetails["sales_tax"]["gaps"];
  } | null;
  readonly incomeTax: {
    readonly from: PlainDate;
    readonly until: PlainDate;
    readonly due: PlainDate;
    readonly cents: Cents;
  } | null;
  readonly taxRate: (StepDetails["tax_rate"] & { readonly checkedOn: PlainDate }) | null;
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

/** One rule looks for one kind of step. A new one is a function of its own in RULES. */
type Rule = (book: Book, f: StepFacts) => readonly FoundStep[];

const isWithin = (book: Book, day: PlainDate, days: number): boolean => day <= addDays(book.today, days);
/** So many bags of it in a usual week. */
function weekly(book: Book, coffeeId: string): number {
  const weeks = book.completeWeeks(8);
  const bags = weeks.reduce((n, w) => n + (w.coffees.find((c) => c.coffeeId === coffeeId)?.bags ?? 0), 0);
  return weeks.length === 0 ? 0 : bags / weeks.length;
}
const endsSoon = (book: Book, f: StepFacts, coffeeId: string): boolean =>
  f.lots.some(
    (l) =>
      l.isLast &&
      l.days <= ENDS_SOON_DAYS &&
      (book.coffee(coffeeId)?.madeOf.some((m) => m.lotId === l.lotId) ?? false),
  );
/** The coffees of the page that can be compared. A set of several is none. */
const shelf = (book: Book, f: StepFacts) =>
  f.page.flatMap((id) => {
    const bag = book.bagAt(id, { place: "counter" });
    const coffee = book.coffee(id);
    return bag && coffee && coffee.parts.length === 0 ? [{ id, bag, coffee }] : [];
  });

// ---- With a date ----

const orderGreen: Rule = (book, f) =>
  f.orders
    .filter((o) => isWithin(book, o.by, 21))
    .slice(0, 3)
    .map((o) => {
      const first = o.lines[0]?.lotId ?? "";
      return {
        kind: "order_green",
        about: o.supplierId ?? first,
        due: o.by,
        worthCents: null,
        detail: {
          supplierId: o.supplierId,
          lots: o.lines.map((l) => ({ lotId: l.lotId, bags: l.bags })),
          runsOutOn: f.lots.find((l) => l.lotId === first)?.runsOutOn ?? null,
          leadDays: f.leadDays(first),
          cents: o.cents,
        },
      };
    });

const salesTax: Rule = (book, { salesTax: tax }) => {
  if (!tax || !isWithin(book, tax.due, 10)) return [];
  const { due, ...detail } = tax;
  return [{ kind: "sales_tax", about: detail.from, due, worthCents: null, detail }];
};
const incomeTax: Rule = (book, { incomeTax: tax }) => {
  if (!tax || !isWithin(book, tax.due, 10)) return [];
  const { due, ...detail } = tax;
  return [{ kind: "income_tax", about: detail.from, due, worthCents: null, detail }];
};
const taxRate: Rule = (book, { taxRate: rate }) => {
  if (!rate) return [];
  const { checkedOn, ...detail } = rate;
  const comes = detail.from > book.today && isWithin(book, detail.from, 21);
  // We have put it right on its first day, or looked it up late.
  const isLate =
    checkedOn >= detail.from && detail.from <= book.today && detail.from > addDays(book.today, -7);
  if (!comes && !isLate) return [];
  const due = comes ? detail.from : book.today;
  // Another rate for the same day is another thing to tell the register.
  return [{ kind: "tax_rate", about: `${detail.from} ${detail.rateBps}`, due, worthCents: null, detail }];
};

const license: Rule = (book, { licenseEndsOn: due }) =>
  due && isWithin(book, due, 30) ? [{ kind: "license", about: "", due, worthCents: null, detail: {} }] : [];

/** The page of a coffee promises it for longer than its green lasts. */
const pageDate: Rule = (book, f) =>
  f.lots.flatMap(({ isLast, runsOutOn, lotId }) => {
    if (!isLast || !runsOutOn) return [];
    return book.facts.coffees.flatMap((c) => {
      const pageSays = f.pageUntil.get(c.id) ?? null;
      const isMadeOfIt = c.onSale && c.madeOf.some((m) => m.lotId === lotId);
      if (!isMadeOfIt || (pageSays !== null && pageSays <= runsOutOn)) return [];
      return [
        {
          kind: "page_date" as const,
          about: c.id,
          due: runsOutOn,
          worthCents: null,
          detail: { coffeeId: c.id, pageSays, endsOn: runsOutOn },
        },
      ];
    });
  });

const cashTight: Rule = (book, { bank }) =>
  bank && isWithin(book, bank.tightOn, 28)
    ? [
        {
          kind: "cash_tight",
          about: "",
          due: bank.tightOn,
          worthCents: null,
          detail: { on: bank.tightOn, cents: bank.cents, floor: bank.floor },
        },
      ]
    : [];

const renewal: Rule = (book, f) =>
  f.renewals
    .filter((r) => r.cents >= 50_000 && isWithin(book, r.on, 60))
    .map((r) => {
      // Its day is a month before the bill, while one can still change.
      const before = addDays(r.on, -30);
      return {
        kind: "renewal",
        about: r.id,
        due: before < book.today ? r.on : before,
        worthCents: null,
        detail: { costId: r.id, name: r.name, cents: r.cents, on: r.on },
      };
    });

const season: Rule = (book, f) =>
  f.seasons
    .filter((s) => s.on >= book.today && isWithin(book, s.on, SEASON_NOTICE_DAYS))
    .map((s) => ({ kind: "season", about: s.what, due: s.on, worthCents: null, detail: s }));

// ---- Tips ----

const batchLoss: Rule = (book, f) =>
  f.oddBatches.map((b) => {
    const size = book.coffee(b.coffeeId)?.sizes.find((s) => s.grams <= SMALL);
    const perLb = size ? (size.price * 453.592) / size.grams : 0;
    return {
      kind: "batch_loss",
      about: `${b.coffeeId} ${b.on}`,
      due: null,
      worthCents: cents(Math.round(b.shortLb * perLb)),
      detail: { coffeeId: b.coffeeId, on: b.on, lossBps: b.lossBps, usualBps: b.usualBps },
    };
  });

const problemPattern: Rule = (_, f) =>
  f.mistakes
    .filter((m) => m.count >= 3)
    .map((m) => ({
      kind: "problem_pattern",
      about: m.problem,
      due: null,
      worthCents: cents(Math.round(m.cents / 6)),
      detail: { problem: m.problem, count: m.count },
    }));

const quietRegulars: Rule = (_, { people, usual }) => {
  const quiet = people?.quiet ?? [];
  if (quiet.length < 3 || !usual) return [];
  const bags = quiet.reduce((n, q) => n + q.bagsAMonth, 0);
  return [
    {
      kind: "quiet_regulars",
      about: "",
      due: null,
      worthCents: cents(Math.round(bags * usual.leftPerBag)),
      detail: { count: quiet.length },
    },
  ];
};

/** One coffee leaves much less than the others, and its price has been the same for two months. */
const raisePrice: Rule = (book, f) => {
  const byShare = shelf(book, f).sort((a, b) => a.bag.leftBps - b.bag.leftBps);
  const [least] = byShare;
  if (!least || byShare.length < 3) return [];
  const middle = byShare[Math.floor(byShare.length / 2)]?.bag.leftBps ?? 0;
  const changed = f.priceChangedOn.get(least.id);
  const isSettled = changed === undefined || changed <= addDays(book.today, -56);
  if (middle - least.bag.leftBps < 500 || !isSettled) return [];
  const dearer = book.bagAt(least.id, { place: "counter", price: cents(least.bag.price + 100) });
  const more = (dearer?.left ?? 0) - least.bag.left;
  return [
    {
      kind: "raise_price",
      about: least.id,
      due: null,
      worthCents: cents(Math.round(weekly(book, least.id) * 4.35 * more)),
      detail: {
        coffeeId: least.id,
        shareBps: least.bag.leftBps,
        canLose: dearer ? priceChange(least.bag.left, dearer.left, 100).canLose : null,
      },
    },
  ];
};

/** The two that leave the most do not stand first. */
const menuOrder: Rule = (book, f) => {
  const all = shelf(book, f);
  const best = all
    .filter((s) => !endsSoon(book, f, s.id))
    .sort((a, b) => b.bag.left - a.bag.left)
    .slice(0, 2)
    .map((s) => s.id);
  const isSo = best.every((id) => f.page.slice(0, 2).includes(id));
  if (all.length < 3 || best.length < 2 || isSo) return [];
  return [{ kind: "menu_order", about: "", due: null, worthCents: null, detail: { coffeeIds: best } }];
};

/** A two-pound bag: there is none, or it sells on their own website and not here. */
const twoPound: Rule = (book, f) => {
  const recent = book.completeWeeks(13);
  if (recent.length < 8) return [];
  const since = recent[0]?.from ?? book.today;
  const sold = (id: string, place: "website" | "eightblocks") => {
    const rows = book.facts.sold.filter((r) => r.coffeeId === id && r.place === place && r.on >= since);
    const all = rows.reduce((n, r) => n + r.bags, 0);
    const big = rows.reduce((n, r) => n + ((r.grams ?? 0) > SMALL ? r.bags : 0), 0);
    return { all, big: big / Math.max(1, all) };
  };
  return shelf(book, f).flatMap(({ id, coffee, bag }): readonly FoundStep[] => {
    if (endsSoon(book, f, id)) return [];
    const step = { kind: "two_pound", about: id, due: null } as const;
    const size = coffee.sizes.find((s) => s.grams > SMALL && s.grams < 1500 && s.onSale);
    if (!size)
      return weekly(book, id) >= 10
        ? [{ ...step, worthCents: null, detail: { coffeeId: id, hasSize: false } }]
        : [];
    const web = sold(id, "website");
    const here = sold(id, "eightblocks");
    if (web.all < 16 || here.all < 8 || web.big < 0.125 || here.big >= 0.05) return [];
    const left = book.bagAt(id, { place: "eightblocks", grams: size.grams });
    const month = (here.all / recent.length) * 4.35 * web.big;
    const worthCents = left ? cents(Math.round(month * (left.left - bag.left))) : null;
    return [{ ...step, worthCents, detail: { coffeeId: id, hasSize: true } }];
  });
};

/** Less than half of the new customers have come back after three months. */
const coffeeSet: Rule = (_, f) => {
  if (f.hasSet || !f.people) return [];
  const points = f.people.curves.flatMap((c) => c.points[3] ?? []);
  const share = points.reduce((n, p) => n + p, 0) / points.length;
  if (points.length === 0 || share >= 50) return [];
  return [
    { kind: "coffee_set", about: "", due: null, worthCents: null, detail: { share: Math.round(share) } },
  ];
};

const billJumped: Rule = (book, f) =>
  f.bills.flatMap((b) => {
    const over = b.cents - b.usual;
    if (over < 2000 || over * 10 < b.usual || b.on < addDays(book.today, -45)) return [];
    return [
      {
        kind: "bill_jumped" as const,
        about: `${b.id} ${b.on}`,
        due: null,
        worthCents: cents(over),
        detail: { costId: b.id, name: b.name, cents: b.cents, usual: b.usual, on: b.on },
      },
    ];
  });

/** In their first eight weeks: the guess that matters the most. */
const makeItExact: Rule = (book, f) => {
  if (!f.startedOn || f.startedOn <= addDays(book.today, -56) || book.firstWeek === null) return [];
  const [guess] = howExact(book, book.week(book.lastWeek), { hasBills: f.hasBills }).guesses;
  if (!guess) return [];
  const [most] = book.facts.coffees
    .filter((c) => c.onSale && c.lossFrom === "usual")
    .sort((a, b) => weekly(book, b.id) - weekly(book, a.id));
  return [
    {
      kind: "make_it_exact",
      about: guess,
      due: null,
      worthCents: null,
      detail: { guess, coffeeId: guess === "loss" ? (most?.id ?? null) : null },
    },
  ];
};

const RULES: readonly Rule[] = [
  orderGreen,
  salesTax,
  incomeTax,
  taxRate,
  license,
  pageDate,
  cashTight,
  renewal,
  season,
  batchLoss,
  problemPattern,
  quietRegulars,
  raisePrice,
  menuOrder,
  twoPound,
  coffeeSet,
  billJumped,
  makeItExact,
];
export const findSteps = (book: Book, f: StepFacts): FoundStep[] => RULES.flatMap((rule) => rule(book, f));
