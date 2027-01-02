import { greenLbFor } from "../../business/bag";
import type { CostKind } from "../../business/costs";
import { OWN_PLACES, type OwnPlace } from "../../business/facts";
import { shopCostsFor } from "../../business/kept";
import { type Cents, cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { type ConnectedNow, connectionsOf } from "./connected-pages";
import type { ExpenseRow } from "./desk";
import { isShopCost, type OpenNumbers, regularNow } from "./open";

// "Start with the numbers" and where they come from (Web 18.1 to 18.12). What is asked, what is known, and what we take
// until somebody says better.

/** Costs that the first page asks for, in its order. Rent and wages first: they are the largest. */
export const FIRST_COSTS = [
  { category: "rent", every: "month" },
  { category: "wages", every: "week" },
  { category: "power_gas", every: "month" },
  { category: "insurance", every: "year" },
  { category: "software", every: "month" },
  { category: "phone_internet", every: "month" },
  { category: "accountant", every: "year" },
  { category: "other", every: "month" },
] as const satisfies readonly { readonly category: CostKind; readonly every: "week" | "month" | "year" }[];
export type FirstCost = (typeof FIRST_COSTS)[number]["category"];

const isRunning = (at: OpenNumbers) =>
  at.desk.regular.filter((r) => r.endedOn === null || r.endedOn >= at.today);

/** How far somebody has come (Web 18.1). */
export function startPage(at: OpenNumbers) {
  const { book, desk } = at;
  const onSale = book.facts.coffees.filter((c) => c.onSale && c.parts.length === 0);
  const priced = onSale.filter((c) => book.greenPerLb(c.id, at.today) !== null);
  return {
    started: desk.setting.startedOn !== null,
    done: desk.setting.startDone,
    coffees: onSale.length,
    beans: priced.length > 0 && priced.length === onSale.length,
    shop: isRunning(at).some((r) => isShopCost(r.category)),
    sales: book.hasOwnNumbers,
  };
}

/** What a pound of green costs, what the roaster takes, and what a bag costs (Web 18.2). */
export function beansPage(at: OpenNumbers) {
  const { book, desk, today } = at;
  const coffees = book.facts.coffees.filter((c) => c.parts.length === 0 && c.onSale);
  const list = coffees.length > 0 ? coffees : book.facts.coffees.filter((c) => c.parts.length === 0);
  const sizes = new Map<number, { label: string; cents: Cents; isUsual: boolean }>();
  for (const c of list) {
    for (const s of c.sizes) {
      const known = sizes.get(s.grams);
      if (known && (!known.isUsual || s.packaging === null)) continue;
      sizes.set(s.grams, {
        label: s.label,
        cents: s.packaging ?? book.packagingOf(c.id, s.grams),
        isUsual: s.packaging === null,
      });
    }
  }
  return {
    coffees: list.map((c) => {
      const small = [...c.sizes].sort((a, b) => a.grams - b.grams)[0];
      return {
        id: c.id,
        name: c.name,
        roast: c.roast,
        lossBps: c.lossBps,
        lossFrom: c.lossFrom,
        /** What their own batches say, beside a number that somebody typed. Null under six of them. */
        weighedBps: at.usualLossOf(c.id)?.usualBps ?? null,
        /** Pounds of green for one small bag: a price times this is what its beans cost. */
        greenLb: small ? greenLbFor(small.grams, c.lossBps) : null,
        size: small?.label ?? null,
        beans: small ? (book.beansIn(c.id, small.grams, today)?.cents ?? null) : null,
        /** Empty: nobody has said yet what it is made of. Then it is one coffee, with its own name. */
        parts: c.madeOf.map((m) => ({
          lotId: m.lotId,
          name: desk.lots.find((l) => l.id === m.lotId)?.name ?? "",
          word: at.lotWord(m.lotId),
          percent: Math.round(m.shareBps / 100),
          centsPerLb: book.greenPrice(m.lotId, today),
        })),
      };
    }),
    sizes: [...sizes]
      .sort((a, b) => a[0] - b[0])
      .map(([grams, s]) => ({ grams, label: s.label, cents: s.cents, isUsual: s.isUsual })),
    lots: desk.lots.filter((l) => !l.closed).map((l) => ({ id: l.id, name: l.name })),
  };
}

/** Rent, wages, power (Web 18.3). */
export function shopCostsPage(at: OpenNumbers) {
  const running = isRunning(at);
  const rows = FIRST_COSTS.map(({ category, every }) => {
    const mine = running.filter((r) => r.category === category);
    const [one] = mine;
    return {
      category,
      every: one?.every ?? every,
      cents: one ? regularNow(at.desk, one).amount : null,
      /** Two bills of one kind are changed one by one, in the list of regular costs. */
      several: mine.length > 1,
    };
  });
  const others = running.filter(
    (r) => isShopCost(r.category) && !FIRST_COSTS.some((f) => f.category === r.category),
  );
  const several = rows.filter((r) => r.several).map((r) => r.category as CostKind);
  // A new amount waits beside the old one until its day.
  const fixed = [...others, ...running.filter((r) => several.includes(r.category))].filter(
    (r) => r.startsOn === null || r.startsOn <= at.today,
  );
  return {
    rows,
    /** What a week of the other regular costs takes. The page adds what is typed to it. */
    othersAWeek: shopCostsFor(
      fixed.map((r) => ({ name: r.name, amountCents: regularNow(at.desk, r).amount, every: r.every })),
      7,
    ),
  };
}

/** How a place told us about some days. */
const howAt = (at: OpenNumbers, place: OwnPlace, from: PlainDate, until: PlainDate) => {
  const { book, desk } = at;
  const file = desk.files.find(
    (f) => f.kind === "sales" && f.place === place && (f.coversUntil ?? f.on) >= from,
  );
  const covered = book.facts.covered.some((c) => c.place === place && c.from <= until && c.until >= from);
  const typed = desk.typed.find(
    (t) => t.place === place && t.what === "coffee" && t.from <= from && t.until >= until,
  );
  const isIn = book.gaps(place, "coffee", from, until).length === 0;
  return { file: file ?? null, covered, typed: typed ?? null, isIn };
};

/** A week in a few numbers (Web 18.4 and 18.8). */
export async function weekToType(at: OpenNumbers, monday: PlainDate = at.book.lastWeek) {
  const { book, desk, today } = at;
  const connected = await connectionsOf(at);
  const until = addDays(monday, 6);
  const before = addDays(monday, -7);
  const n = book.week(monday);
  const previous = book.week(before);
  const usual = usualAt(at, monday);
  const other = (what: "drinks_and_food" | "goods") =>
    desk.typed.find((t) => t.what === what && t.from <= monday && t.until >= until)?.amount ?? null;
  const notes = desk.notes.filter((x) => x.on >= monday && x.on <= until);
  return {
    from: monday,
    until,
    isLast: monday === book.lastWeek,
    places: OWN_PLACES.map((place) => {
      const how = howAt(at, place, monday, until);
      const sold = n.places.find((p) => p.place === place)?.sales ?? null;
      return {
        place,
        sells: book.sellsAt(place),
        /** Null: nobody has told us yet. */
        cents: how.isIn && book.sellsAt(place) ? sold : how.typed ? how.typed.amount : null,
        /** The file says it, so there is nothing to type. */
        fromFile: how.covered,
        before: previous.places.find((p) => p.place === place && p.how !== "missing")?.sales ?? null,
        usual: usual.get(place) ?? null,
        sendsFiles: desk.files.some((f) => f.kind === "sales" && f.place === place),
        ...connectedAt(connected, place),
      };
    }).sort((a, b) => ORDER.indexOf(a.place) - ORDER.indexOf(b.place)),
    here: n.places.find((p) => p.place === "eightblocks")?.sales ?? cents(0),
    balance: desk.balance && { on: desk.balance.on, cents: desk.balance.amount },
    typedToday: desk.balance?.on === today,
    note: notes[0]?.body ?? null,
    noteId: notes[0]?.id ?? null,
    drinks: other("drinks_and_food"),
    goods: other("goods"),
    /** What the files say about them. Then there is nothing to type, or only what is not in a file. */
    drinksFromFile: book.otherFromFiles("drinks_and_food", monday, until),
    goodsFromFile: book.otherFromFiles("goods", monday, until),
    sellsDrinks: desk.setting.sellsDrinks,
    drinksCostBps: desk.setting.drinksCostBps,
    /** Coffee that nobody paid for, written down for this week so far. */
    notSoldLb: book.facts.notSold.reduce((a, x) => a + (x.on >= monday && x.on <= until ? x.pounds : 0), 0),
    /** What the coffee left, and what the shop took: the page about drinks puts its own line between them. */
    afterBags: n.afterBags,
    shop: cents(n.shop + n.oneOffs),
  };
}
/** What hands in the numbers of this place by itself, and the orders in it that wait for a word. */
const connectedAt = (all: readonly ConnectedNow[], place: OwnPlace) => {
  const c = all.find((x) => x.places.some((p) => p === place));
  const w = c?.waits.find((x) => x.place === place);
  return {
    connected: c?.source === "shopify" || c?.source === "square" ? c.source : null,
    waits: w?.fileId ? { fileId: w.fileId, count: w.count } : null,
  };
};
const ORDER: readonly OwnPlace[] = ["counter", "website", "wholesale"];

/** The average of the last four weeks that a place has a number for. Null: fewer than three. */
export function usualAt(at: OpenNumbers, monday: PlainDate): ReadonlyMap<OwnPlace, Cents> {
  const usual = new Map<OwnPlace, Cents>();
  for (const place of OWN_PLACES) {
    const sales: number[] = [];
    for (let i = 1; i <= 8 && sales.length < 4; i++) {
      const p = at.book.week(addDays(monday, -7 * i)).places.find((x) => x.place === place);
      if (p && p.how !== "missing" && p.sales > 0) sales.push(p.sales);
    }
    if (sales.length >= 3)
      usual.set(place, cents(Math.round(sales.reduce((a, b) => a + b, 0) / sales.length)));
  }
  return usual;
}

/** Twice as much as usual, or half: a slip of the finger more often than a wonder. Small amounts jump by themselves. */
export const looksLikeASlip = (typed: Cents, usual: Cents | undefined): boolean =>
  usual !== undefined && usual >= 5000 && (typed >= usual * 2 || typed <= usual / 2);

const withoutReceipt = (list: readonly ExpenseRow[], today: PlainDate): number =>
  list.filter((e) => e.receiptId === null && e.paidOn <= today && e.paidOn >= addDays(today, -62)).length;

/** Where the numbers come from (Web 18.6). */
export async function connectPage(at: OpenNumbers) {
  const { book, desk, today, tx, shop } = at;
  const connected = await connectionsOf(at);
  const { rates, wholesale } = book.facts;
  const lastOf = (place: OwnPlace): PlainDate | null => {
    const days = [
      ...book.facts.covered.filter((c) => c.place === place).map((c) => c.until),
      ...desk.typed.filter((t) => t.place === place && t.what === "coffee").map((t) => t.until),
    ].filter((d) => d < today);
    return days.sort().at(-1) ?? null;
  };
  const rows = ORDER.map((place) => {
    const file = desk.files.find((f) => f.kind === "sales" && f.place === place);
    const typed = desk.typed.find((t) => t.place === place && t.what === "coffee");
    const isFile = file !== undefined && (!typed || file.on >= typed.on);
    return {
      place,
      how: !file && !typed ? ("none" as const) : isFile ? ("file" as const) : ("typed" as const),
      /** The day we heard about it, and the last day it covers. */
      on: (isFile ? file?.on : typed?.on) ?? null,
      until: lastOf(place),
      ...connectedAt(connected, place),
    };
  });
  const letIn = await tx.numbers.letIn(shop.id);
  return {
    places: rows,
    connected,
    sellsHere: book.sellsAt("eightblocks"),
    costs: {
      on: desk.expenses.find((e) => e.paidOn <= today)?.paidOn ?? null,
      withoutReceipt: withoutReceipt(desk.expenses, today),
      waiting: desk.receipts.length,
    },
    green: { on: desk.counted[0]?.on ?? null, lots: desk.lots.filter((l) => !l.closed).length },
    rates: {
      counter: { rateBps: rates.counter.rateBps, fixed: rates.counter.fixed },
      website: { rateBps: rates.website.rateBps, fixed: rates.website.fixed },
      box: rates.website.box,
      freePostage: rates.website.freePostage,
    },
    wholesale: {
      centsPerLb: wholesale.centsPerLb,
      bagLb: wholesale.bagLb,
      bagCents: wholesale.packaging,
      sells: book.sellsAt("wholesale"),
    },
    wants: [...(await tx.numbers.wants(shop.id))],
    letInUntil: letIn?.until ?? null,
  };
}

/** What we tell, and to whom (Web 18.9). */
export async function alertsAbout(at: OpenNumbers) {
  const readers = await at.tx.numbers.readers(at.shop.id);
  return {
    /** Whoever may read the review and has not switched it off. */
    review: readers.filter((r) => r.role !== "staff").map((r) => r.name.split(" ")[0] ?? r.name),
    floor: at.desk.setting.cashFloor,
    hasBalance: at.desk.balance !== null,
  };
}
