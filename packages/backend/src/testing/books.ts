import type { DB } from "@eightblocks/adapters";
import { addDays, atLocal, type PlainDate, plainDate } from "@eightblocks/core";
import { type Insertable, type Kysely, sql } from "kysely";
import { FIRST_MONDAY, GRAMS, type SampleKey, sampleSales } from "./sales";

// Everything Blue Door typed, sent and counted since January 2026: the numbers behind the pages 15 to 18 of the
// designs. Today is Thursday, April 15, 2027.

const ZONE = "America/Chicago";
const day = (text: string): PlainDate => plainDate(text);
const dollars = (n: number): number => Math.round(n * 100);

type Lot = "brazil" | "sumatra" | "guji" | "marcala" | "rwanda" | "decaf";

const LOTS: Readonly<
  Record<
    Lot,
    {
      readonly from: "midwest" | "lakefront";
      readonly bagLb: number;
      readonly code?: string;
      readonly harvest?: string;
      readonly isLast?: boolean;
      /** Pounds on the shelf when the first book begins, and on April 14, and what the books said that day. */
      readonly opening: number;
      readonly counted: number;
      readonly books: number;
      /** Day it came, bags, dollars a pound. */
      readonly bought: readonly (readonly [string, number, number])[];
    }
  >
> = {
  brazil: {
    from: "midwest",
    bagLb: 132,
    code: "BR-1180",
    opening: 467.3,
    counted: 404,
    books: 402,
    bought: [
      ["2026-01-28", 3, 4.95],
      ["2026-03-11", 3, 4.95],
      ["2026-04-22", 3, 4.95],
      ["2026-06-03", 3, 4.95],
      ["2026-07-22", 3, 4.95],
      ["2026-08-26", 3, 4.95],
      ["2026-09-30", 4, 4.95],
      ["2026-11-04", 4, 4.95],
      ["2026-12-16", 4, 4.95],
      ["2027-01-27", 4, 4.35],
      ["2027-03-03", 4, 4.35],
    ],
  },
  sumatra: {
    from: "midwest",
    bagLb: 132,
    code: "SM-0412",
    opening: 153.6,
    counted: 131,
    books: 135,
    bought: [
      ["2026-01-21", 1, 5.7],
      ["2026-02-25", 1, 5.7],
      ["2026-04-08", 1, 5.7],
      ["2026-05-13", 1, 5.7],
      ["2026-06-24", 1, 5.7],
      ["2026-08-05", 1, 5.7],
      ["2026-09-09", 1, 5.7],
      ["2026-10-14", 1, 5.7],
      ["2026-11-11", 1, 5.7],
      ["2026-12-09", 1, 5.7],
      ["2027-01-13", 1, 5.25],
      ["2027-02-17", 1, 5.25],
      ["2027-03-03", 1, 5.25],
    ],
  },
  guji: {
    from: "lakefront",
    bagLb: 66,
    code: "LF-2231",
    harvest: "December 2025",
    opening: 160.3,
    counted: 92,
    books: 95,
    bought: [
      ["2026-02-04", 2, 6.9],
      ["2026-03-11", 2, 6.9],
      ["2026-04-22", 2, 6.9],
      ["2026-06-03", 2, 6.95],
      ["2026-07-09", 3, 6.95],
      ["2026-09-10", 4, 7.6],
      ["2026-11-12", 4, 7.95],
      ["2027-01-14", 3, 7.4],
      ["2027-03-18", 2, 7.4],
    ],
  },
  marcala: {
    from: "midwest",
    bagLb: 66,
    code: "HN-0733",
    opening: 110,
    counted: 104,
    books: 106,
    bought: [
      ["2026-01-21", 2, 5.9],
      ["2026-03-11", 2, 5.9],
      ["2026-05-13", 2, 5.9],
      ["2026-07-01", 2, 5.9],
      ["2026-08-12", 2, 5.9],
      ["2026-10-14", 2, 5.9],
      ["2026-12-09", 2, 5.9],
      ["2027-02-03", 2, 5.55],
    ],
  },
  rwanda: {
    from: "lakefront",
    bagLb: 66,
    code: "LF-2190",
    isLast: true,
    opening: 90.4,
    counted: 30,
    books: 31,
    bought: [
      ["2026-02-04", 1, 7.1],
      ["2026-03-11", 1, 7.1],
      ["2026-04-15", 1, 7.1],
      ["2026-05-20", 1, 7.1],
      ["2026-07-01", 1, 7.1],
      ["2026-08-05", 1, 7.1],
      ["2026-09-10", 1, 7.1],
      ["2026-10-14", 1, 7.1],
      ["2026-11-12", 2, 7.1],
      ["2026-12-30", 1, 7.1],
      ["2027-02-04", 2, 6.85],
    ],
  },
  decaf: {
    from: "midwest",
    bagLb: 66,
    code: "PE-0091",
    opening: 62.2,
    counted: 66,
    books: 66,
    bought: [
      ["2026-01-21", 1, 6.95],
      ["2026-03-11", 1, 6.95],
      ["2026-04-22", 1, 6.95],
      ["2026-06-03", 1, 6.95],
      ["2026-07-22", 1, 6.95],
      ["2026-09-09", 1, 6.95],
      ["2026-10-14", 1, 6.95],
      ["2026-11-04", 2, 6.95],
      ["2027-01-13", 1, 6.6],
      ["2027-02-17", 1, 6.6],
      ["2027-03-24", 1, 6.6],
    ],
  },
};
const SHORT: Readonly<Record<Lot, string>> = {
  brazil: "Brazil",
  sumatra: "Sumatra",
  guji: "Guji",
  marcala: "Marcala",
  rwanda: "Rwanda",
  decaf: "Decaf",
};

const SUPPLIERS = {
  midwest: {
    name: "Midwest Green Importers",
    contact: "Paul",
    email: "orders@midwestgreen.example",
    lead: 9,
  },
  lakefront: {
    name: "Lakefront Coffee Traders",
    contact: "Dee",
    email: "orders@lakefront.example",
    lead: 12,
  },
} as const;

type Every = "week" | "month" | "year";
/** What comes back by itself. `on`: the days on which it was paid since January 2026. */
const REGULAR: readonly {
  readonly name: string;
  readonly category: Insertable<DB["regular_cost"]>["category"];
  readonly amount: number;
  readonly every: Every;
  readonly next: string;
  readonly to: string;
  readonly from: string;
  readonly note?: string;
  readonly unlike?: Readonly<Record<string, number>>;
  readonly noReceipt?: readonly string[];
}[] = [
  {
    name: "Rent",
    category: "rent",
    amount: 2400,
    every: "month",
    next: "2027-05-01",
    to: "Milwaukee Ave Properties",
    from: "2026-01-01",
  },
  {
    name: "Wages, Jamie",
    category: "wages",
    amount: 360,
    every: "week",
    next: "2027-04-16",
    to: "Jamie Ruiz",
    from: "2026-01-02",
  },
  {
    name: "Power and gas",
    category: "power_gas",
    amount: 285,
    every: "month",
    next: "2027-05-12",
    to: "Power and gas",
    from: "2026-01-12",
    // Twelve bills of $285 on average, and one that jumped.
    unlike: {
      "2026-05": 251.2,
      "2026-06": 268.9,
      "2026-07": 301.4,
      "2026-08": 309.7,
      "2026-09": 281.3,
      "2026-10": 262.5,
      "2026-11": 273.8,
      "2026-12": 296.1,
      "2027-01": 305.2,
      "2027-02": 289.6,
      "2027-03": 322.1,
      "2027-04": 258.2,
    },
  },
  {
    name: "Insurance",
    category: "insurance",
    amount: 1776,
    every: "year",
    next: "2027-08-01",
    to: "Prairie Mutual",
    from: "2026-08-01",
  },
  {
    name: "Website and software",
    category: "software",
    amount: 126,
    every: "month",
    next: "2027-05-08",
    to: "Website and software",
    from: "2026-01-08",
  },
  {
    name: "Phone and internet",
    category: "phone_internet",
    amount: 88,
    every: "month",
    next: "2027-04-20",
    to: "Phone and internet",
    from: "2026-01-20",
  },
  {
    name: "Accountant",
    category: "accountant",
    amount: 900,
    every: "year",
    next: "2028-03-15",
    to: "Kim and Ortiz, accountants",
    from: "2026-03-15",
    note: "Tax return",
  },
  {
    name: "Cleaning and waste",
    category: "cleaning",
    amount: 64,
    every: "month",
    next: "2027-04-28",
    to: "Cleaning and waste",
    from: "2026-01-28",
    noReceipt: [
      "2026-02",
      "2026-04",
      "2026-05",
      "2026-07",
      "2026-08",
      "2026-10",
      "2026-11",
      "2026-12",
      "2027-03",
    ],
  },
  {
    name: "City license",
    category: "license",
    amount: 330,
    every: "year",
    next: "2028-01-15",
    to: "City of Chicago",
    from: "2026-01-15",
  },
];
const OWN_PAY = { amount: 650, next: "2027-04-16", from: "2026-01-02" };

const ONCE: readonly {
  readonly on: string;
  readonly to: string;
  readonly category: Insertable<DB["expense"]>["category"];
  readonly amount: number;
  readonly note: string;
  readonly noReceipt?: boolean;
}[] = [
  {
    on: "2026-02-10",
    to: "Lakeside Packaging",
    category: "bags_labels",
    amount: 612,
    note: "1,000 bags with valve",
  },
  {
    on: "2026-05-12",
    to: "Lakeside Packaging",
    category: "bags_labels",
    amount: 612,
    note: "1,000 bags with valve",
  },
  {
    on: "2026-08-11",
    to: "Lakeside Packaging",
    category: "bags_labels",
    amount: 612,
    note: "1,000 bags with valve",
  },
  { on: "2026-10-20", to: "Roaster Parts Co.", category: "repairs", amount: 88.4, note: "Thermocouple" },
  {
    on: "2026-10-27",
    to: "Lakeside Packaging",
    category: "bags_labels",
    amount: 744,
    note: "1,000 bags and 200 gift boxes",
  },
  {
    on: "2027-01-12",
    to: "Lakeside Packaging",
    category: "bags_labels",
    amount: 612,
    note: "1,000 bags with valve",
  },
  { on: "2027-01-19", to: "Roaster Parts Co.", category: "repairs", amount: 163.6, note: "Cooling fan" },
  {
    on: "2027-03-09",
    to: "Lakeside Packaging",
    category: "bags_labels",
    amount: 612,
    note: "1,000 bags with valve",
  },
  {
    on: "2027-03-23",
    to: "Roaster Parts Co.",
    category: "repairs",
    amount: 148.6,
    note: "Bearing and belt",
    noReceipt: true,
  },
];

/** Green in and roasted out, by coffee. The last ones of Tuesday stand first on the page (Web 16.9). */
const GUJI = [
  ["2027-02-23", 16.2, 14.12],
  ["2027-02-23", 16.2, 14.05],
  ["2027-03-02", 14.5, 12.6],
  ["2027-03-02", 14.5, 12.66],
  ["2027-03-09", 15, 13.08],
  ["2027-03-09", 15, 13.02],
  ["2027-03-16", 14, 12.21],
  ["2027-03-16", 14, 12.15],
  ["2027-03-23", 13.5, 11.72],
  ["2027-03-23", 13.5, 11.76],
  ["2027-03-30", 15.5, 12.77],
  ["2027-03-30", 15.5, 13.47],
  ["2027-04-06", 14.6, 12.7],
  ["2027-04-06", 14.6, 12.73],
  ["2027-04-13", 14.2, 12.33],
  ["2027-04-13", 14.2, 12.37],
] as const;
const TUESDAY = [
  ["decafp", 550, 13.4, 11.4, "First batch, cold drum"],
  ["rwanda", 585, 16.2, 14.1, null],
  ["marcala", 620, 19, 16.1, null],
] as const;

interface Batch {
  readonly key: SampleKey;
  readonly on: string;
  readonly at: number;
  readonly number: number;
  readonly green: number;
  readonly roasted: number;
  readonly note: string | null;
}
function batches(): Batch[] {
  const around = [0.4, -0.6, 0.2, -0.3, 0.7, -0.1, 0.3, -0.5, 0.1, 0.5, -0.4, 0, 0.6, -0.2];
  const made = (
    key: SampleKey,
    days: readonly string[],
    each: number,
    green: number,
    usual: number,
    odd?: readonly [string, number, number],
  ): Batch[] => {
    let n = 0;
    return days.flatMap((on) =>
      Array.from({ length: each }, (_, i) => {
        const k = n++;
        const loss = odd?.[0] === on && odd[1] === i ? odd[2] : usual + (around[k % 14] ?? 0) * 0.9;
        const pounds = Math.round((green + (around[(k * 5) % 14] ?? 0)) * 10) / 10;
        return {
          key,
          on,
          at: 540 + i * 35 + (key === "brazil" ? 120 : 0),
          number: i + 1,
          green: pounds,
          roasted: Math.round(pounds * (1 - loss / 100) * 100) / 100,
          note: null,
        };
      }),
    );
  };
  return [
    ...GUJI.map(
      ([on, green, roasted], i): Batch => ({
        key: "guji",
        on,
        at: 665 + (i % 2) * 35,
        number: (i % 2) + 1,
        green,
        roasted,
        note: null,
      }),
    ),
    ...TUESDAY.map(([key, at, green, roasted, note]) => ({
      key,
      on: "2027-04-13",
      at,
      number: 1,
      green,
      roasted,
      note,
    })),
    ...made("house", ["2027-03-11", "2027-03-18", "2027-03-25", "2027-04-01", "2027-04-08"], 3, 23.4, 18, [
      "2027-04-08",
      1,
      21.4,
    ]),
    ...made(
      "brazil",
      ["2027-03-04", "2027-03-11", "2027-03-18", "2027-03-25", "2027-04-01", "2027-04-08"],
      2,
      24,
      16,
    ),
  ];
}

interface Shop {
  readonly id: string;
  readonly slug: string;
  readonly coffees: Readonly<
    Record<string, { readonly id: string; readonly sizes: Readonly<Record<string, string>> }>
  >;
}

/** Many rows at once, in parts that the database takes. */
async function many<T extends keyof DB & string>(
  db: Kysely<DB>,
  table: T,
  rows: readonly Insertable<DB[T]>[],
): Promise<void> {
  for (let i = 0; i < rows.length; i += 1000) {
    await db
      .insertInto(table)
      .values(rows.slice(i, i + 1000) as never)
      .execute();
  }
}

const uuid = (() => {
  let n = 0;
  return (): string => `b1de0000-0000-4000-8000-${(++n).toString(16).padStart(12, "0")}`;
})();

export async function writeBooks(db: Kysely<DB>, shop: Shop, by: string): Promise<void> {
  const at = (on: string | PlainDate, minutes: number): Date => atLocal(on as PlainDate, minutes, ZONE);
  const roastery_id = shop.id;
  const coffeeOf = (key: SampleKey): string => (shop.coffees[key] as { id: string }).id;

  // ---- settings
  await db
    .insertInto("numbers_setting")
    .values({
      roastery_id,
      started_at: at("2026-01-05", 540),
      start_done_at: at("2026-01-05", 545),
      cash_floor_cents: 250_000,
      income_tax_bps: 2500,
      sales_tax_every: "quarter",
      wholesale_bag_cents: 115,
    })
    .execute();
  await db
    .updateTable("place_rate")
    .set({ box_cents: 62, free_postage_cents: 810 })
    .where("roastery_id", "=", roastery_id)
    .where("place", "=", "website")
    .execute();

  // ---- what was sold
  const { orders, people } = sampleSales();
  const persons = people.map((p) => ({ id: uuid(), ...p }));
  await many(
    db,
    "own_customer",
    persons.map((p) => ({ id: p.id, roastery_id, email: p.email, name: p.name, may_write: p.mayWrite })),
  );
  const files: Record<string, string> = {};
  for (const [place, source, name] of [
    ["website", "shopify", "orders_export_apr12.csv"],
    ["counter", "square", "items-2027-04-12.csv"],
    ["wholesale", "csv", "invoices.csv"],
  ] as const) {
    files[place] = uuid();
    await db
      .insertInto("business_file")
      .values({
        id: files[place],
        roastery_id,
        kind: "sales",
        place,
        source,
        name,
        covers_from: FIRST_MONDAY,
        covers_until: day("2027-04-11"),
        brought: orders.filter((o) => o.place === place).length,
        sent_by: by,
        sent_at: at("2027-04-12", 430),
        done_at: at("2027-04-12", 432),
      })
      .execute();
  }
  const rows = orders.map((o) => ({ id: uuid(), order: o }));
  await many(
    db,
    "imported_order",
    rows.map(({ id, order: o }) => ({
      id,
      roastery_id,
      place: o.place,
      external_id: o.number,
      sold_at: at(o.on, o.at),
      amount_cents: o.lines.reduce((n, l) => n + l.cents, 0),
      own_customer_id: o.person === null ? null : (persons[o.person]?.id ?? null),
      business_file_id: files[o.place] ?? null,
      mailed: o.mailed,
      free_postage: o.freePostage,
    })),
  );
  const NAMES: Readonly<Record<SampleKey, string>> = {
    house: "House Espresso",
    brazil: "Brazil Cerrado",
    guji: "Ethiopia Guji Hambela",
    marcala: "Honduras Marcala",
    rwanda: "Rwanda Nyamasheke",
    decafp: "Decaf Peru Cajamarca",
  };
  await many(
    db,
    "imported_order_line",
    rows.flatMap(({ id, order: o }) =>
      o.lines.map((l) => ({
        imported_order_id: id,
        roastery_id,
        product_id: coffeeOf(l.key),
        name: NAMES[l.key],
        grams: GRAMS[l.size],
        quantity: l.quantity,
        amount_cents: l.cents,
      })),
    ),
  );

  // ---- green coffee
  const suppliers: Record<string, string> = {};
  for (const [key, s] of Object.entries(SUPPLIERS)) {
    const row = await db
      .insertInto("supplier")
      .values({ roastery_id, name: s.name, contact: s.contact, email: s.email, lead_days: s.lead })
      .onConflict((c) =>
        c
          .columns(["roastery_id", "name"])
          .doUpdateSet({ contact: s.contact, email: s.email, lead_days: s.lead }),
      )
      .returning("id")
      .executeTakeFirstOrThrow();
    suppliers[key] = row.id;
  }
  const known = await db
    .selectFrom("green_lot")
    .select(["id", "name"])
    .where("roastery_id", "=", roastery_id)
    .execute();
  await db.deleteFrom("green_purchase").where("roastery_id", "=", roastery_id).execute();
  const paidGreen = new Map<string, { from: keyof typeof SUPPLIERS; cents: number; what: string[] }>();
  for (const [key, lot] of Object.entries(LOTS) as [Lot, (typeof LOTS)[Lot]][]) {
    const id = known.find((l) =>
      l.name.toLowerCase().includes(key === "decaf" ? "decaf" : SHORT[key].toLowerCase()),
    )?.id;
    if (!id) throw new Error(`No green lot for ${key}`);
    await db
      .updateTable("green_lot")
      .set({
        supplier_id: suppliers[lot.from] ?? null,
        lot_code: lot.code ?? null,
        harvest: lot.harvest ?? null,
        bag_lb: lot.bagLb,
        is_last: lot.isLast ?? false,
      })
      .where("id", "=", id)
      .execute();
    await many(
      db,
      "green_purchase",
      lot.bought.map(([on, bags, price]) => ({
        roastery_id,
        green_lot_id: id,
        pounds: bags * lot.bagLb,
        cents_per_lb: dollars(price),
        ordered_on: addDays(day(on), -SUPPLIERS[lot.from].lead),
        expected_on: day(on),
        arrived_on: day(on),
        added_by: by,
      })),
    );
    for (const [on, bags, price] of lot.bought) {
      const bill = paidGreen.get(`${on} ${lot.from}`) ?? { from: lot.from, cents: 0, what: [] };
      bill.cents += Math.round(bags * lot.bagLb * price * 100);
      bill.what.push(`${SHORT[key]} ${bags} ${bags === 1 ? "bag" : "bags"}`);
      paidGreen.set(`${on} ${lot.from}`, bill);
    }
    await many(db, "green_count", [
      {
        roastery_id,
        green_lot_id: id,
        counted_at: at("2025-12-28", 600),
        pounds: lot.opening,
        books_pounds: null,
        counted_by: by,
      },
      ...(key === "guji"
        ? [
            {
              roastery_id,
              green_lot_id: id,
              counted_at: at("2027-03-17", 960),
              pounds: 79,
              books_pounds: 81,
              counted_by: by,
            },
          ]
        : []),
      {
        roastery_id,
        green_lot_id: id,
        counted_at: at("2027-04-14", 960),
        pounds: lot.counted,
        books_pounds: lot.books,
        counted_by: by,
      },
    ]);
  }
  await many(
    db,
    "roast_batch",
    batches().map((b) => ({
      roastery_id,
      product_id: coffeeOf(b.key),
      batch_number: b.number,
      roasted_at: at(b.on, b.at),
      green_lb: b.green,
      roasted_lb: b.roasted,
      note: b.note,
      weighed_by: by,
    })),
  );

  // ---- costs, with their receipts
  const TODAY = day("2027-04-15");
  const expenses: Insertable<DB["expense"]>[] = [];
  const receipts: Insertable<DB["receipt"]>[] = [];
  const pay = (e: Omit<Insertable<DB["expense"]>, "roastery_id" | "added_by">, receipt: boolean) => {
    const receipt_id = receipt ? uuid() : null;
    if (receipt_id) {
      receipts.push({
        id: receipt_id,
        roastery_id,
        file_key: "private/receipts/demo.jpg",
        came_by: "photo",
        from_whom: e.paid_to,
        status: "used",
        keep_until: addDays(e.paid_on as PlainDate, 7 * 365 + 2),
        created_at: at(e.paid_on as PlainDate, 900),
      });
    }
    expenses.push({ ...e, roastery_id, added_by: by, receipt_id });
  };
  for (const c of REGULAR) {
    const id = uuid();
    await db
      .insertInto("regular_cost")
      .values({
        id,
        roastery_id,
        name: c.name,
        category: c.category,
        amount_cents: dollars(c.amount),
        every: c.every,
        next_on: day(c.next),
        created_at: at("2026-01-05", 540),
      })
      .execute();
    let on = day(c.from);
    while (on <= TODAY && on < c.next) {
      const month = on.slice(0, 7);
      pay(
        {
          paid_on: on,
          paid_to: c.to,
          category: c.category,
          amount_cents: dollars(c.unlike?.[month] ?? c.amount),
          note: c.note ? `${Number(on.slice(0, 4)) - 1} ${c.note.toLowerCase()}` : null,
          regular_cost_id: id,
        },
        !c.noReceipt?.includes(month),
      );
      on =
        c.every === "week"
          ? addDays(on, 7)
          : c.every === "month"
            ? (nextMonth(on) as PlainDate)
            : (`${Number(on.slice(0, 4)) + 1}${on.slice(4)}` as PlainDate);
    }
  }
  const pays = uuid();
  await db
    .insertInto("regular_cost")
    .values({
      id: pays,
      roastery_id,
      name: "Your own pay",
      category: "owner_pay",
      amount_cents: dollars(OWN_PAY.amount),
      every: "week",
      next_on: day(OWN_PAY.next),
      created_at: at("2026-01-05", 540),
    })
    .execute();
  for (const o of ONCE) {
    pay(
      {
        paid_on: day(o.on),
        paid_to: o.to,
        category: o.category,
        amount_cents: dollars(o.amount),
        note: o.note,
      },
      !o.noReceipt,
    );
  }
  for (const [key, bill] of paidGreen) {
    pay(
      {
        paid_on: day(key.slice(0, 10)),
        paid_to: SUPPLIERS[bill.from].name,
        category: "green",
        amount_cents: bill.cents,
        note: bill.what.join(", "),
      },
      true,
    );
  }
  await many(db, "receipt", receipts);
  await many(db, "expense", expenses);
  await many(
    db,
    "payee_memory",
    [
      ["Roaster Parts Co.", "repairs"],
      ["Lakeside Packaging", "bags_labels"],
      ["Midwest Green Importers", "green"],
      ["Lakefront Coffee Traders", "green"],
    ].map(([paid_to = "", category = ""]) => ({ roastery_id, paid_to, category })),
  );
  await many(
    db,
    "bank_balance",
    [
      ["2027-04-05", 498_000],
      ["2027-04-15", 540_000],
    ].map(([on, amount]) => ({
      roastery_id,
      on_date: day(String(on)),
      amount_cents: Number(amount),
      typed_by: by,
    })),
  );

  // ---- cafés, and the tax
  for (const [name, sells, paper, from] of [
    ["Corner Table Cafe", true, "have", "2025-05-12"],
    ["Oak Table Cafe", true, "missing", null],
    ["Fullerton Studio", false, "missing", null],
  ] as const) {
    const row = await db
      .insertInto("wholesale_customer")
      .values({
        roastery_id,
        name,
        email: `hello@${name.toLowerCase().replaceAll(" ", "")}.example`,
        sells_it_on: sells,
        resale_certificate: paper,
        certificate_from: from ? day(from) : null,
        created_at: at("2026-01-05", 560),
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    // The office gets one bag of House every other week and drinks it.
    if (!sells) {
      await db
        .insertInto("wholesale_taxed")
        .values({
          wholesale_customer_id: row.id,
          roastery_id,
          period_start: day("2027-01-01"),
          amount_cents: 37_200,
          typed_by: by,
        })
        .execute();
    }
  }
  for (const [from, until, due, taxed, paid, filed, number] of [
    ["2026-04-01", "2026-06-30", "2026-07-20", 27_143, 333, "2026-07-17", "1-884-201-776"],
    ["2026-07-01", "2026-09-30", "2026-10-20", 27_256, 381, "2026-10-18", "1-902-118-340"],
    ["2026-10-01", "2026-12-31", "2027-01-20", 37_551, 553, "2027-01-19", "0-117-530-912"],
  ] as const) {
    // The whole sheet of that day: 1.75% came off for filing on time, and cafés took about a quarter of the rest.
    const tax = Math.round(paid / 0.9825);
    const resale = Math.round(taxed * 0.28);
    const sheet = {
      tookIn: taxed + tax + resale,
      comesOff: resale + tax,
      taxed,
      general: 0,
      generalTax: 0,
      groceries: taxed,
      groceriesTax: tax,
      discount: tax - paid,
      toPay: paid,
    };
    await db
      .insertInto("tax_filing")
      .values({
        roastery_id,
        period_start: day(from),
        period_end: day(until),
        due_on: day(due),
        sheet: JSON.stringify(Object.fromEntries(Object.entries(sheet).map(([k, v]) => [k, v * 100]))),
        filed_on: day(filed),
        paid_cents: paid * 100,
        confirmation: number,
      })
      .execute();
  }
  await many(db, "tax_aside", [
    {
      roastery_id,
      kind: "paid",
      on_date: day("2027-04-14"),
      amount_cents: 252_000,
      for_due_date: day("2027-04-15"),
      added_by: by,
    },
    {
      roastery_id,
      kind: "put_aside",
      on_date: day("2027-04-05"),
      amount_cents: 21_700,
      for_due_date: day("2027-06-15"),
      added_by: by,
    },
  ]);

  // ---- what only the owner knows
  await db
    .insertInto("plan_event")
    .values({
      roastery_id,
      name: "Farmers market",
      starts_on: day("2027-05-09"),
      ends_on: day("2027-05-09"),
      extra_bags: 22,
      added_by: by,
      created_at: at("2027-04-12", 440),
    })
    .execute();
  await many(
    db,
    "timeline_note",
    (
      [
        ["2026-09-21", "event", "Oak Table orders"],
        ["2026-12-14", "event", "Gift boxes"],
        ["2027-01-12", "price", "House to $18"],
        ["2027-02-01", "event", "Eight Blocks starts"],
        ["2027-04-10", "weather", "Rain all Saturday. The market next door did not open."],
      ] as const
    ).map(([on, about, body]) => ({
      roastery_id,
      on_date: day(on),
      about,
      body,
      added_by: by,
      created_at: at(on, 1000),
    })),
  );
  await db
    .insertInto("goal")
    .values({
      roastery_id,
      amount_cents: 120_000,
      by_date: day("2027-09-30"),
      created_at: at("2027-01-04", 500),
    })
    .execute();
  await db
    .insertInto("month_note")
    .values({
      roastery_id,
      month: day("2027-03-01"),
      went_well: "House at $18 from Jan 12. Nobody complained. Eight Blocks brought seven new people.",
      to_change: "Too many bags of Decaf left over. Roast it every other week?",
      updated_at: at("2027-04-05", 460),
    })
    .execute();
  await db
    .updateTable("product")
    .set({ on_sale_until: day("2027-05-30") })
    .where("id", "=", coffeeOf("rwanda"))
    .execute();
  // A trigger writes a line for each price that changes. This one is older than the database.
  await sql`
    insert into price_change (product_variant_id, roastery_id, old_cents, new_cents, changed_by, changed_at)
    values (${shop.coffees.house?.sizes["12 oz"]}, ${roastery_id}, 1700, 1800, ${by}, ${at("2027-01-12", 470)}),
           (${shop.coffees.house?.sizes["2 lb"]}, ${roastery_id}, 4000, 4200, ${by}, ${at("2027-01-12", 470)})`.execute(
    db,
  );
}

const nextMonth = (on: PlainDate): string => {
  const [y = 0, m = 0, d = 0] = on.split("-").map(Number);
  return m === 12
    ? `${y + 1}-01-${String(d).padStart(2, "0")}`
    : `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
