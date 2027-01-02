import { lossOf } from "../../business/roast-loss";
import { type Cents, cents } from "../../shared/money";
import { addDays, firstOfMonth, monthOf, type PlainDate, plainDate } from "../../shared/plain-date";
import type { FarBack } from "./desk";
import type { OpenNumbers } from "./open";

// The files that leave with their owner: one folder for the accountant (Web 17.8), and everything there is (18.6).
// Each is a table. How an amount or a kind of cost is written is the business of whoever makes the file.

/** `money` stands in cents, `cost` is a kind of cost, `place` one of the places a shop sells at. */
export type CellAs = "text" | "number" | "money" | "cost" | "place";
export interface FolderTable {
  readonly file: string;
  readonly columns: readonly { readonly name: string; readonly as: CellAs }[];
  readonly rows: readonly (readonly (string | number | null)[])[];
}
const columns = (...all: readonly (readonly [string, CellAs])[]) => all.map(([name, as]) => ({ name, as }));
const yesNo = (is: boolean): string => (is ? "yes" : "no");
/** Where an order stands, in a table. Everything else is open. */
const STATES: Readonly<Record<string, string>> = {
  shipped: "on its way",
  fulfilled: "done",
  expired: "nobody came",
  cancelled: "cancelled",
  refunded: "money back",
};
const sum = (all: readonly Cents[]): Cents => cents(all.reduce((n, c) => n + c, 0));
const pounds = (n: number): number => Math.round(n * 100) / 100;

const monthsOf = (year: number, today: PlainDate): string[] =>
  Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter(
    (m) => firstOfMonth(m) <= today,
  );

/** Sales, costs by kind, and what was kept, month by month. The same sum as on every page. */
function profitAndLoss(at: OpenNumbers, months: readonly string[]): FolderTable {
  const { book } = at;
  const known = new Set(book.monthsWithNumbers());
  return {
    file: "profit-and-loss",
    columns: columns(
      ["Month", "text"],
      ["Sales on Eight Blocks", "money"],
      ["Sales on your website", "money"],
      ["Sales at your counter", "money"],
      ["Wholesale", "money"],
      ["Coffee sold", "money"],
      ["Drinks and food, after milk and cups", "money"],
      ["Beans", "money"],
      ["Bags and labels", "money"],
      ["Card fees and commission", "money"],
      ["Postage", "money"],
      ["Coffee nobody paid for", "money"],
      ["The shop: rent, wages, and the rest", "money"],
      ["Paid once", "money"],
      ["Kept, before your own pay and income tax", "money"],
      ["Every number is in", "text"],
    ),
    rows: months
      .filter((m) => known.has(m))
      .map((m) => {
        const n = book.month(m);
        const at_ = (place: string) => sum(n.places.filter((p) => p.place === place).map((p) => p.sales));
        return [
          m,
          at_("eightblocks"),
          at_("website"),
          at_("counter"),
          at_("wholesale"),
          n.sales,
          n.drinks.left,
          -n.beans,
          -n.packaging,
          -n.fees,
          -n.postage,
          -n.notSold,
          -n.shop,
          -n.oneOffs,
          n.kept,
          yesNo(n.missing.length === 0),
        ];
      }),
  };
}
function salesByPlace(at: OpenNumbers, months: readonly string[]): FolderTable {
  const { book } = at;
  const known = new Set(book.monthsWithNumbers());
  return {
    file: "sales-by-place",
    columns: columns(
      ["Month", "text"],
      ["Place", "place"],
      ["Sales, without tax", "money"],
      ["Orders", "number"],
      ["Bags", "number"],
      ["Fees", "money"],
      ["Postage you paid", "money"],
      ["How we know", "text"],
    ),
    rows: months
      .filter((m) => known.has(m))
      .flatMap((m) =>
        book
          .month(m)
          .places.map((p) => [
            m,
            p.place,
            p.sales,
            p.orders,
            p.bags,
            p.fees,
            p.postage,
            p.how === "live" ? "counted by Eight Blocks" : p.how === "missing" ? "not complete" : p.how,
          ]),
      ),
  };
}
const payments = (at: OpenNumbers, from: PlainDate, until: PlainDate): FolderTable => ({
  file: "costs",
  columns: columns(
    ["Paid on", "text"],
    ["Paid to", "text"],
    ["For", "cost"],
    ["Note", "text"],
    ["Amount", "money"],
    ["Receipt", "text"],
    ["Counted over so many years", "number"],
  ),
  rows: [...at.desk.expenses]
    .filter((e) => e.paidOn >= from && e.paidOn <= until)
    .sort((a, b) => (a.paidOn < b.paidOn ? -1 : 1))
    .map((e) => [
      e.paidOn,
      e.paidTo,
      e.category,
      e.note,
      e.amount,
      yesNo(e.receiptId !== null),
      e.lastsYears,
    ]),
});
/** One line for each kind of cost, one column for each month. */
function costsByKind(at: OpenNumbers, months: readonly string[]): FolderTable {
  const kinds = new Map<string, Map<string, number>>();
  for (const e of at.desk.expenses) {
    const month = monthOf(e.paidOn);
    if (!months.includes(month)) continue;
    const row = kinds.get(e.category) ?? new Map<string, number>();
    row.set(month, (row.get(month) ?? 0) + e.amount);
    kinds.set(e.category, row);
  }
  return {
    file: "costs-by-kind",
    columns: columns(["For", "cost"], ...months.map((m) => [m, "money"] as const), ["The year", "money"]),
    rows: [...kinds]
      .map(([kind, row]) => [
        kind,
        ...months.map((m) => row.get(m) ?? 0),
        [...row.values()].reduce((a, b) => a + b, 0),
      ])
      .sort((a, b) => Number(b.at(-1)) - Number(a.at(-1))),
  };
}
const filings = (at: OpenNumbers, from: PlainDate, until: PlainDate): FolderTable => ({
  file: "sales-tax",
  columns: columns(
    ["From", "text"],
    ["Until", "text"],
    ["Taken in, with tax", "money"],
    ["Taxed sales", "money"],
    ["Paid", "money"],
    ["Filed on", "text"],
    ["Confirmation number", "text"],
  ),
  rows: [...at.desk.filings]
    .filter((f) => f.filedOn !== null && f.from >= from && f.until <= until)
    .sort((a, b) => (a.from < b.from ? -1 : 1))
    .map((f) => [
      f.from,
      f.until,
      Math.round(f.sheet.tookIn ?? 0),
      Math.round(f.sheet.taxed ?? 0),
      f.paid,
      f.filedOn,
      f.confirmation,
    ]),
});
/** Green and bags on a day, at what they cost. */
function shelfOn(at: OpenNumbers, day: PlainDate): FolderTable {
  const { book, desk } = at;
  const sizes = new Map(
    book.facts.coffees.flatMap((c) => c.sizes.map((s) => [s.id, { coffee: c, size: s }] as const)),
  );
  return {
    file: "on-the-shelf",
    columns: columns(
      ["What", "text"],
      ["How much", "number"],
      ["Unit", "text"],
      ["Cost of one", "money"],
      ["Worth", "money"],
    ),
    rows: [
      ...desk.lots.flatMap((l) => {
        const have = book.onHand(l.id, day) ?? 0;
        const price = book.greenPrice(l.id, day);
        return have <= 0
          ? []
          : [
              [
                `Green, ${l.name}`,
                pounds(have),
                "lb",
                price,
                price === null ? null : Math.round(have * price),
              ],
            ];
      }),
      ...desk.shelf
        .filter((s) => s.on === day && s.bags > 0)
        .flatMap((s) => {
          const known = sizes.get(s.sizeId);
          if (!known) return [];
          const bag = book.bagAt(known.coffee.id, { place: "counter", grams: known.size.grams });
          // What stands on the shelf is worth its beans and its bag, not the price on it.
          const cost = bag === null ? null : cents(bag.beans + bag.packaging);
          return [
            [
              `${known.coffee.name}, ${known.size.label}`,
              s.bags,
              "bags",
              cost,
              cost === null ? null : cost * s.bags,
            ],
          ];
        }),
    ],
  };
}

/** So much has to be open for the folder of a year: also the weeks before, because they say what is usual. */
export const backTo = (year: number): FarBack => ({
  since: addDays(plainDate(`${year}-01-01`), -70),
  byDay: false,
});
export const FROM_THE_FIRST_DAY: FarBack = { since: plainDate("2000-01-01"), byDay: true };

/** One folder for the accountant. */
export function yearFolder(at: OpenNumbers, year: number) {
  const from = plainDate(`${year}-01-01`);
  const end = plainDate(`${year}-12-31`);
  const until = end < at.today ? end : at.today;
  const months = monthsOf(year, at.today);
  const own = at.desk.years.find((y) => y.year === year) ?? null;
  const tables: FolderTable[] = [
    profitAndLoss(at, months),
    costsByKind(at, months),
    payments(at, from, until),
    salesByPlace(at, months),
    filings(at, from, end),
    shelfOn(at, until),
    {
      file: "miles-and-home-office",
      columns: columns(["What", "text"], ["How much", "number"], ["Unit", "text"]),
      rows: [
        ...(own?.miles ? [["Driven for the business", own.miles, "miles"]] : []),
        ...(own?.homeOffice ? [["Office at home", own.homeOffice, "square feet"]] : []),
      ],
    },
  ];
  return { year, shop: at.shop.name, until, tables: tables.filter((t) => t.rows.length > 0) };
}

/**
 * Everything a shop has typed, sent, or sold here, as it is kept. Their own customers are in it for whoever may read
 * names: an accountant gets the rest.
 */
export async function everything(at: OpenNumbers, withNames: boolean) {
  const { book, desk, today } = at;
  const { facts } = book;
  const names = new Map(facts.coffees.map((c) => [c.id, c.name] as const));
  const lots = new Map(desk.lots.map((l) => [l.id, l.name] as const));
  const first = plainDate("2000-01-01");
  const last = plainDate("2100-01-01");
  const months = book.monthsWithNumbers();
  const people = withNames ? await at.tx.numbers.ownCustomers(at.shop.id, at.shop.timeZone) : [];
  const here = await at.tx.numbers.sellsHere(at.shop.id, at.shop.timeZone);
  const tables: FolderTable[] = [
    profitAndLoss(at, months),
    {
      file: "sales",
      columns: columns(
        ["Day", "text"],
        ["Place", "place"],
        ["Coffee", "text"],
        ["Grams", "number"],
        ["Bags", "number"],
        ["Amount, without tax", "money"],
      ),
      rows: [...facts.sold]
        .sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0))
        .map((s) => [
          s.on,
          s.place,
          s.coffeeId === null ? "Other coffee" : (names.get(s.coffeeId) ?? ""),
          s.grams,
          s.bags,
          s.cents,
        ]),
    },
    {
      file: "orders-here",
      columns: columns(
        ["Order", "text"],
        ["Ordered on", "text"],
        ["Handed over or mailed on", "text"],
        ["How", "text"],
        ["State", "text"],
        ["Coffee", "text"],
        ["Price", "money"],
        ["Commission", "money"],
        ["Card fee", "money"],
        ["Sales tax", "money"],
        ["At your bank on", "text"],
      ),
      rows: here.orders.map((o) => [
        o.number,
        o.orderedOn,
        o.outOn,
        o.get === "pickup" ? "pickup" : "mail",
        STATES[o.status] ?? "open",
        o.coffee,
        o.price,
        o.commission,
        o.cardFee,
        o.tax,
        o.paidOn,
      ]),
    },
    {
      file: "payouts",
      columns: columns(
        ["For", "text"],
        ["From", "text"],
        ["Until", "text"],
        ["Amount", "money"],
        ["At your bank on", "text"],
        ["State", "text"],
      ),
      rows: here.payouts.map((p) => [
        p.kind === "sales" ? "coffee" : "sales tax",
        p.from,
        p.until,
        p.amount,
        p.arrivesOn,
        p.status === "failed" ? "sent back by the bank" : p.status === "planned" ? "leaves soon" : "sent",
      ]),
    },
    {
      file: "coffees",
      columns: columns(
        ["Coffee", "text"],
        ["Size", "text"],
        ["Price", "money"],
        ["On sale", "text"],
        ["Tastes of", "text"],
        ["Origin", "text"],
        ["Producer", "text"],
        ["Process", "text"],
        ["Variety", "text"],
      ),
      rows: here.coffees.map((c) => [
        c.name,
        c.size,
        c.price,
        yesNo(c.isOnSale),
        c.notes.join(", "),
        c.origin,
        c.producer,
        c.process,
        c.variety,
      ]),
    },
    {
      file: "typed-numbers",
      columns: columns(
        ["Place", "place"],
        ["What", "text"],
        ["From", "text"],
        ["Until", "text"],
        ["Amount", "money"],
      ),
      rows: desk.typed.map((t) => [
        t.place,
        t.what === "coffee"
          ? "Coffee"
          : t.what === "goods"
            ? "Mugs, filters, and the like"
            : "Drinks and food",
        t.from,
        t.until,
        t.amount,
      ]),
    },
    payments(at, first, last),
    {
      file: "regular-costs",
      columns: columns(
        ["What", "text"],
        ["For", "cost"],
        ["Amount", "money"],
        ["Every", "text"],
        ["Next", "text"],
        ["From", "text"],
        ["Until", "text"],
      ),
      rows: desk.regular.map((r) => [r.name, r.category, r.amount, r.every, r.nextOn, r.startsOn, r.endedOn]),
    },
    {
      file: "green-bought",
      columns: columns(
        ["Green", "text"],
        ["Pounds", "number"],
        ["A pound", "money"],
        ["Ordered on", "text"],
        ["Arrived on", "text"],
      ),
      rows: desk.bought.map((b) => [
        lots.get(b.lotId) ?? "",
        b.pounds,
        b.centsPerLb,
        b.orderedOn,
        b.arrivedOn,
      ]),
    },
    {
      file: "green-counted",
      columns: columns(
        ["Green", "text"],
        ["Day", "text"],
        ["Counted, lb", "number"],
        ["By the books, lb", "number"],
      ),
      rows: desk.counted.map((c) => [lots.get(c.lotId) ?? "", c.on, c.pounds, c.books]),
    },
    {
      file: "roast-log",
      columns: columns(
        ["Day", "text"],
        ["Coffee", "text"],
        ["Batch", "number"],
        ["Green in, lb", "number"],
        ["Roasted out, lb", "number"],
        ["Lost, percent", "number"],
        ["Note", "text"],
      ),
      rows: desk.batches.map((b) => [
        b.on,
        names.get(b.coffeeId) ?? "",
        b.number,
        b.greenLb,
        b.roastedLb,
        lossOf(b) / 100,
        b.note,
      ]),
    },
    filings(at, first, last),
    {
      file: "wholesale-customers",
      columns: columns(
        ["Who", "text"],
        ["Email", "text"],
        ["Sells it on", "text"],
        ["Certificate", "text"],
        ["Signed on", "text"],
      ),
      rows: [
        ...desk.buyers.map((b) => [
          b.name,
          b.email,
          yesNo(b.sellsItOn),
          b.sellsItOn ? b.certificate : "not needed",
          b.certificateFrom,
        ]),
        // Who orders here. Its papers lie with its account.
        ...[...new Map(desk.business.months.map((m) => [m.accountId, m])).values()].map((m) => [
          m.company,
          null,
          yesNo(!m.taxed),
          m.taxed ? "not needed" : "have",
          m.certificateFrom,
        ]),
      ],
    },
    {
      file: "customers",
      columns: columns(
        ["Name", "text"],
        ["Email", "text"],
        ["May get messages", "text"],
        ["First order", "text"],
        ["Last order", "text"],
        ["Orders", "number"],
        ["Amount", "money"],
      ),
      rows: people.map((p) => [p.name, p.email, yesNo(p.mayWrite), p.firstOn, p.lastOn, p.orders, p.cents]),
    },
    {
      file: "notes",
      columns: columns(["Day", "text"], ["About", "text"], ["Note", "text"], ["Every year", "text"]),
      rows: desk.notes.map((n) => [n.on, n.about, n.body, yesNo(n.everyYear)]),
    },
    {
      file: "events",
      columns: columns(
        ["What", "text"],
        ["From", "text"],
        ["Until", "text"],
        ["Again", "text"],
        ["Bags more than usual", "number"],
      ),
      rows: desk.events.map((e) => [e.name, e.from, e.until, e.again.replace("_", " "), e.extraBags]),
    },
  ];
  return { shop: at.shop.name, on: today, tables: tables.filter((t) => t.rows.length > 0) };
}
