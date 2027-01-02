import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";
import { byId, Every, Id, Money, Month, Short, shop } from "./fields";
import { CostKind, OwnPlace } from "./numbers";

// The owner's numbers: costs, tax and the year (Web 17 and 18).

/** The same, with what nobody types: card fees and commission, and postage that the shop paid itself. */
export const PaidFor = z.enum([...CostKind.options, "fees", "postage_own"]);
export type PaidFor = z.infer<typeof PaidFor>;
/** Cents of each dollar of a month. */
export const OfADollar = z.object({
  month: z.string(),
  kept: z.number(),
  beans: z.number(),
  bag: z.number(),
  shop: z.number(),
  oneOffs: Cents,
  shopCents: Cents,
});
export type OfADollar = z.infer<typeof OfADollar>;
export const CostsPage = z.object({
  month: z.string(),
  isOver: z.boolean(),
  older: z.string().nullable(),
  newer: z.string().nullable(),
  total: Cents,
  usual: Cents.nullable(),
  usualSoFar: Cents.nullable().describe(
    "While the month goes on: the average of earlier months until the same day.",
  ),
  stands: z.array(
    z.object({
      category: PaidFor,
      cents: Cents,
    }),
  ),
  kinds: z.array(
    z.object({
      category: PaidFor,
      cents: Cents,
      usual: Cents.nullable(),
    }),
  ),
  dollar: z
    .object({
      now: OfADollar,
      before: OfADollar.nullable(),
    })
    .nullable(),
  /** What a tenth more for green would take from a week. */
  greenUp: Cents.nullable(),
  payments: z.array(
    z.object({
      id: z.string(),
      on: Day,
      paidTo: z.string(),
      note: z.string().nullable(),
      category: CostKind,
      cents: Cents,
      receiptId: z.string().nullable(),
    }),
  ),
  withoutReceipt: z.number(),
  /** Payments from the bank that nobody has explained yet. */
  bankWaits: z.number(),
  waiting: z.array(
    z.object({
      id: z.string(),
      from: z.string().nullable(),
      cents: Cents.nullable(),
      on: Day,
      cameBy: z.enum(["photo", "email", "upload"]),
    }),
  ),
  planned: z.array(
    z.object({
      id: z.string(),
      on: Day,
      paidTo: z.string(),
      category: CostKind,
      cents: Cents,
    }),
  ),
  greenOnShelf: Day.nullable(),
  oneOff: z.string().nullable(),
});
export type CostsPage = z.infer<typeof CostsPage>;
export const ExpensePage = z.object({
  id: z.string(),
  paidOn: Day,
  paidTo: z.string(),
  category: CostKind,
  cents: Cents,
  note: z.string().nullable(),
  lastsYears: z.number().nullable(),
  regularId: z.string().nullable(),
  receiptId: z.string().nullable(),
});
export type ExpensePage = z.infer<typeof ExpensePage>;
/** The same cost with a new amount, from that day on. */
const CostAfter = z
  .object({
    id: z.string(),
    from: Day,
    cents: Cents,
  })
  .nullable();
export const RegularPage = z.object({
  title: z.string(),
  weekCents: Cents,
  rows: z.array(
    z.object({
      /** Another amount is on its way. */
      followedBy: CostAfter,
      week: z.number(),
      id: z.string(),
      name: z.string(),
      category: CostKind,
      cents: Cents,
      typed: Cents,
      /** Worked out from so many bills. */
      bills: z.number(),
      every: z.enum(["month", "quarter", "year", "week"]),
      nextOn: Day.nullable(),
    }),
  ),
  lasting: z.array(
    z.object({
      week: z.number(),
      id: z.string(),
      name: z.string(),
      cents: Cents,
      years: z.number(),
      since: Day,
    }),
  ),
  /** Their own pay and a loan: not a cost of the shop, and in the plan for the bank all the same. */
  own: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: CostKind,
      cents: Cents,
      every: z.enum(["month", "quarter", "year", "week"]),
      nextOn: Day.nullable(),
      followedBy: CostAfter,
    }),
  ),
  /** Costs that begin later and replace nothing. */
  later: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: CostKind,
      cents: Cents,
      every: z.enum(["month", "quarter", "year", "week"]),
      from: Day,
    }),
  ),
  look: z.array(
    z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("bill_jumped"),
        about: z.string(),
        name: z.string(),
        cents: Cents,
        usual: Cents,
        on: Day,
        percent: z.number(),
      }),
      z.object({
        remindOn: Day.optional(),
        kind: z.literal("renewal"),
        about: z.string(),
        name: z.string(),
        cents: Cents,
        usual: Cents,
        on: Day,
        percent: z.number(),
      }),
    ]),
  ),
  perDay: Cents,
});
export type RegularPage = z.infer<typeof RegularPage>;
export const RegularRow = z.object({
  id: z.string(),
  name: z.string(),
  category: CostKind,
  cents: Cents,
  every: z.enum(["month", "quarter", "year", "week"]),
  nextOn: Day,
  startsOn: Day.nullable(),
  endedOn: Day.nullable(),
  /** Weeks were counted with it. So another amount counts from `nextOn` on, and they keep the old one. */
  keepsPast: z.boolean(),
});
export type RegularRow = z.infer<typeof RegularRow>;
/** What came in for these days after the form was sent, or went out again. */
const SinceFiled = z.object({ sold: Cents, tax: Cents });
export const SalesTaxPage = z.discriminatedUnion("ready", [
  z.object({
    ready: z.literal(false),
  }),
  z.object({
    ready: z.literal(true),
    title: z.string(),
    from: Day,
    until: Day,
    isOver: z.boolean(),
    dueOn: Day,
    every: z.enum(["month", "quarter", "year"]),
    everyIsKnown: z.boolean(),
    filed: z
      .object({
        on: Day,
        paid: Cents.nullable(),
        confirmation: z.string().nullable(),
        since: SinceFiled.nullable(),
      })
      .nullable(),
    /** The return before this one, when something came in for it after it was filed. */
    before: z.object({ from: Day, until: Day, since: SinceFiled }).nullable(),
    form: z.object({
      name: z.string(),
      site: z.string(),
      url: z.string(),
      resale: z.string(),
      lines: z.record(z.string(), z.string()),
    }),
    state: z.string(),
    town: z.string(),
    sheet: z.object({
      /** (1) Everything that came in, the tax included. */
      tookIn: Cents,
      /** (2) What comes off: sales for resale, and the tax itself. */
      comesOff: Cents,
      /** (3) What is taxed. */
      taxed: Cents,
      /** (4a, 4b) */
      general: Cents,
      generalTax: Cents,
      /** (5c, 5d) */
      groceries: Cents,
      groceriesTax: Cents,
      /** (10) For filing on time. */
      discount: Cents,
      /** (25) */
      toPay: Cents,
    }),
    /** What is to pay if it is filed until `dueOn`, and after it. */
    toPay: z.object({ onTime: Cents, late: Cents }),
    resale: Cents,
    drinkers: Cents,
    groceryRates: z.array(z.number()),
    /** The rate changed in the middle: from this day on it was the last one. */
    changedOn: Day.nullable(),
    generalRateBps: z.number(),
    discountBps: z.number(),
    onTime: z.boolean(),
    /** Days for which nobody told us what one of their own places sold. */
    gaps: z.array(z.object({ place: OwnPlace, days: z.array(Day) })),
    buyers: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        email: z.string().nullable(),
        sellsItOn: z.boolean(),
        certificate: z.enum(["missing", "asked", "have"]),
        certificateFrom: Day.nullable(),
        endsOn: Day.nullable(),
        hasPaper: z.boolean(),
        bought: Cents.nullable(),
      }),
    ),
    /** Cafés and offices that order here (13.4): nobody has to type them. Whoever was taxed and not, stands here twice. */
    business: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        sellsItOn: z.boolean(),
        endsOn: Day.nullable(),
        bought: Cents,
      }),
    ),
    sellsWholesale: z.boolean(),
    townNote: z.string().nullable(),
    here: z.object({
      coffee: Cents,
      tax: Cents,
    }),
    filedBy: z.enum(["eightblocks", "roastery"]),
    marketplaceFrom: Cents,
    payout: z
      .object({
        on: Day,
        cents: Cents,
        kind: z.enum(["sales_tax", "sales"]),
      })
      .nullable(),
    running: z
      .object({
        since: Day,
        cents: Cents,
      })
      .nullable(),
    next: z.object({
      from: Day,
      until: Day,
      dueOn: Day,
    }),
    aMonth: Cents,
    earlier: z.array(
      z.object({
        from: Day,
        until: Day,
        taxed: Cents,
        paid: Cents.nullable(),
        filedOn: Day.nullable(),
        confirmation: z.string().nullable(),
      }),
    ),
  }),
]);
export type SalesTaxPage = z.infer<typeof SalesTaxPage>;
export const IncomeTaxPage = z.object({
  title: z.string(),
  today: Day,
  bps: z.number().nullable(),
  kept: Cents.nullable(),
  aside: Cents.nullable(),
  /** Already moved for this week. */
  movedOn: Day.nullable(),
  next: z
    .object({
      from: Day,
      dueOn: Day,
      needed: Cents,
      aside: Cents,
    })
    .nullable(),
  parts: z.array(
    z.object({
      from: Day,
      until: Day,
      dueOn: Day,
      cents: Cents.nullable(),
      paidOn: Day.nullable(),
      isNext: z.boolean(),
    }),
  ),
});
export type IncomeTaxPage = z.infer<typeof IncomeTaxPage>;
export const YearPage = z.object({
  year: z.number(),
  years: z.array(z.number()),
  isOver: z.boolean(),
  months: z.number(),
  places: z.boolean(),
  payments: z.number(),
  withoutReceipt: z.number(),
  filings: z.number(),
  withoutNumber: z.number(),
  greenLb: z.number(),
  greenCents: Cents,
  shelfBags: z.number().nullable(),
  miles: z.number().nullable(),
  homeOffice: z.number().nullable(),
  soldHere: z.boolean(),
});
export type YearPage = z.infer<typeof YearPage>;
/** A table for a file. `money` stands in cents, `cost` is a kind of cost, `place` a place they sell at. */
export const FolderTable = z.object({
  file: z.string(),
  columns: z.array(z.object({ name: z.string(), as: z.enum(["text", "number", "money", "cost", "place"]) })),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))),
});
export type FolderTable = z.infer<typeof FolderTable>;
const PaymentBrief = z.object({ id: z.string(), paidTo: z.string(), on: Day, cents: Cents });
export const ReceiptPage = z.object({
  id: z.string(),
  key: z.string(),
  isPdf: z.boolean(),
  cameBy: z.enum(["photo", "email", "upload"]),
  from: z.string().nullable(),
  on: Day,
  state: z.discriminatedUnion("is", [
    z.object({ is: z.literal("waiting") }),
    /** `of`: the payment it is attached to. */
    z.object({ is: z.literal("used"), of: PaymentBrief.nullable() }),
    z.object({ is: z.literal("not_a_cost") }),
  ]),
  isReceipt: z.boolean(),
  wasRead: z.boolean(),
  paidTo: z.string().nullable(),
  paidOn: Day.nullable(),
  cents: Cents.nullable(),
  orCents: Cents.nullable(),
  /** The paper is not in dollars. Then `cents` is empty, and the owner types how many dollars left the bank. */
  foreign: z.object({ currency: z.string(), amount: Cents.nullable() }).nullable(),
  category: CostKind.nullable(),
  green: z.array(
    z.object({
      name: z.string(),
      pounds: z.number(),
      /** Empty, if the paper is not in dollars. */
      centsPerLb: Cents.nullable(),
      lotId: z.string().nullable(),
    }),
  ),
  /** A payment that looks like it and has no receipt. */
  match: PaymentBrief.nullable(),
});
export type ReceiptPage = z.infer<typeof ReceiptPage>;
export const getCosts = endpoint({
  id: "getCosts",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/costs",
  door: "numbers",
  what: "What was paid in a month, against a usual one.",
  params: shop,
  query: z.object({ month: Month.optional() }),
  answer: CostsPage,
});
export const getCost = endpoint({
  id: "getCost",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/costs/:id",
  door: "numbers",
  what: "One payment.",
  params: byId,
  answer: ExpensePage,
});
export const saveCost = endpoint({
  id: "saveCost",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/costs",
  door: "manager",
  what: "A payment, once or again and again. With an id it is changed.",
  params: shop,
  body: z.object({
    id: z.uuid().nullable(),
    paidOn: Day,
    paidTo: Short,
    category: CostKind,
    cents: Money.min(1),
    note: z.string().trim().max(300).nullable(),
    lastsYears: z.number().int().min(1).max(30).nullable(),
    regularId: z.uuid().nullable(),
    receiptId: z.uuid().nullable(),
    every: Every.nullable().optional(),
    interestCents: Money.nullable().optional(),
  }),
  answer: Id,
  once: true,
});
export const deleteCost = endpoint({
  id: "deleteCost",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/costs/:id",
  door: "manager",
  what: "Takes a payment off the list.",
  params: byId,
  answer: Done,
});
export const getRegularCosts = endpoint({
  id: "getRegularCosts",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/regular-costs",
  door: "numbers",
  what: "Rent, wages, and everything that comes back by itself.",
  params: shop,
  answer: RegularPage,
});
export const getRegularCost = endpoint({
  id: "getRegularCost",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/regular-costs/:id",
  door: "numbers",
  what: "One regular cost.",
  params: byId,
  answer: RegularRow,
});
export const saveRegularCost = endpoint({
  id: "saveRegularCost",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/regular-costs",
  door: "manager",
  what: "A cost that comes back. A new amount from a later day leaves the weeks before as they were.",
  params: shop,
  body: z.object({
    id: z.uuid().nullable(),
    name: Short,
    category: CostKind,
    cents: Money.min(1),
    every: Every,
    nextOn: Day,
    endedOn: Day.nullable(),
  }),
  answer: Id,
});
export const deleteRegularCost = endpoint({
  id: "deleteRegularCost",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/regular-costs/:id",
  door: "manager",
  what: "Typed by mistake: gone from every week.",
  params: byId,
  answer: Done,
});
export const sendReceipt = endpoint({
  id: "sendReceipt",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/receipts",
  door: "manager",
  what: "A photo or a PDF of a receipt. The file itself is the body. A computer reads it, and it waits for a yes.",
  params: shop,
  answer: Id,
});
export const sendNumbersPaper = endpoint({
  id: "sendNumbersPaper",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/papers",
  door: "manager",
  what: "A photo or a PDF for a form, such as a certificate. The file itself is the body.",
  params: shop,
  answer: Id,
});
export const getReceipt = endpoint({
  id: "getReceipt",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/receipts/:id",
  door: "numbers",
  what: "What was read, the payment it may belong to, and the picture for an hour.",
  params: byId,
  answer: ReceiptPage.omit({ key: true }).extend({ url: z.string() }),
});
export const attachReceipt = endpoint({
  id: "attachReceipt",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/receipts/:id/attach",
  door: "manager",
  what: "“Yes”, it belongs to this payment.",
  params: byId,
  body: z.object({ costId: z.uuid() }),
  answer: Done,
});
export const receiptIsNoCost = endpoint({
  id: "receiptIsNoCost",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/receipts/:id/not-a-cost",
  door: "manager",
  what: "This is no cost of the shop. The picture goes away.",
  params: byId,
  answer: Done,
});
export const getSalesTax = endpoint({
  id: "getSalesTax",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/tax",
  door: "numbers",
  what: "The lines for the state’s form.",
  params: shop,
  query: z.object({ from: Day.optional() }),
  answer: SalesTaxPage,
});
export const taxFiled = endpoint({
  id: "taxFiled",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/tax/filed",
  door: "manager",
  what: "“I filed it.” The lines stay as they were that day.",
  params: shop,
  body: z.object({
    from: Day,
    filedOn: Day,
    paidCents: Money.nullable(),
    confirmation: z.string().trim().max(80).nullable(),
  }),
  answer: z.object({ next: Day }),
});
export const saveBuyer = endpoint({
  id: "saveBuyer",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/buyers",
  door: "manager",
  what: "Who buys wholesale: sells it on with a certificate, or drinks it. With an id it is changed.",
  params: shop,
  body: z.object({
    id: z.uuid().nullable(),
    name: Short,
    email: z.string().trim().toLowerCase().pipe(z.email().max(200)).nullable(),
    sellsItOn: z.boolean(),
    certificate: z.enum(["missing", "asked", "have"]),
    certificateFrom: Day.nullable(),
    uploadId: z.uuid().nullable().optional(),
  }),
  answer: Id,
});
export const deleteBuyer = endpoint({
  id: "deleteBuyer",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/buyers/:id",
  door: "manager",
  what: "Somebody who does not buy anymore.",
  params: byId,
  answer: Done,
});
export const getBuyerPaper = endpoint({
  id: "getBuyerPaper",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/buyers/:id/paper",
  door: "numbers",
  what: "The certificate, for an hour.",
  params: byId,
  answer: z.object({ url: z.string() }),
});
export const setBought = endpoint({
  id: "setBought",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/buyers/:id/bought",
  door: "manager",
  what: "What went to an office in one tax period. They drink it, so it is taxed.",
  params: byId,
  body: z.object({ period: Day, cents: Money }),
  answer: Done,
});
export const getIncomeTax = endpoint({
  id: "getIncomeTax",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/income-tax",
  door: "numbers",
  what: "What to put aside this week, and the four payments of a year.",
  params: shop,
  answer: IncomeTaxPage,
});
export const putAside = endpoint({
  id: "putAside",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/income-tax/aside",
  door: "manager",
  what: "“I moved it.”",
  params: shop,
  body: z.object({ cents: Money.min(1) }),
  answer: Done,
  once: true,
});
export const paidIncomeTax = endpoint({
  id: "paidIncomeTax",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/income-tax/paid",
  door: "manager",
  what: "One of the four payments of a year is made.",
  params: shop,
  body: z.object({ dueOn: Day, cents: Money, on: Day }),
  answer: Done,
});
export const getYear = endpoint({
  id: "getYear",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/year",
  door: "numbers",
  what: "What is in the folder for the accountant.",
  params: shop,
  query: z.object({ year: z.coerce.number().int().min(2020).max(2100).optional() }),
  answer: YearPage,
});
export const getYearFolder = endpoint({
  id: "getYearFolder",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/year/:year/folder",
  door: "numbers",
  what: "The tables of the folder for the accountant.",
  params: shop.extend({ year: z.coerce.number().int().min(2020).max(2100) }),
  answer: z.object({ year: z.number(), shop: z.string(), until: Day, tables: z.array(FolderTable) }),
});
export const getEverything = endpoint({
  id: "getEverything",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/everything",
  door: "numbers",
  what: "All a shop has typed, sent, or sold here, as tables. It is theirs, also when they leave.",
  params: shop,
  answer: z.object({ shop: z.string(), on: Day, tables: z.array(FolderTable) }),
});
export const saveYear = endpoint({
  id: "saveYear",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/year/:year",
  door: "manager",
  what: "What only the owner knows: miles, and a room at home.",
  params: shop.extend({ year: z.coerce.number().int().min(2020).max(2100) }),
  body: z.object({
    miles: z.number().int().min(0).max(200_000).nullable().optional(),
    homeOffice: z.number().int().min(0).max(5000).nullable().optional(),
  }),
  answer: Done,
});
export const countBags = endpoint({
  id: "countBags",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/year/:year/shelf",
  door: "staff",
  what: "Bags on the shelf on the last day of a year.",
  params: shop.extend({ year: z.coerce.number().int().min(2020).max(2100) }),
  body: z.object({
    counts: z.array(z.object({ sizeId: z.uuid(), bags: z.number().int().min(0).max(100_000) })).max(500),
  }),
  answer: Done,
});
