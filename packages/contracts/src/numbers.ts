import { z } from "zod";
import { Cents, Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";
import {
  AheadPage,
  AlertsAbout,
  ArrivedPage,
  BagsPage,
  BeansPage,
  CashPage,
  CoffeeNumbers,
  ConnectPage,
  CostKind,
  CostsPage,
  CountPage,
  CustomersPage,
  EventEffect,
  ExpensePage,
  FilePage,
  FirstAnswer,
  FolderTable,
  GoalPage,
  GreenOrderPage,
  GreenPage,
  HerePage,
  HowPage,
  IncomeTaxPage,
  LogPage,
  LotPage,
  MonthPage,
  NoteAbout,
  OwnPlace,
  ReceiptPage,
  RegularLook,
  RegularPage,
  RegularRow,
  RoastingPage,
  SalesPage,
  SalesTaxPage,
  SeasonsPage,
  ShopCostsPage,
  StartPage,
  WeekPage,
  WeekToType,
  WeighPage,
  WhatIfBase,
  WhatIfNow,
  YearPage,
} from "./numbers-pages";

// The owner's numbers: the review, the plan, costs, tax and where it all comes from (Web 15 to 18, 9.3). Read by owner,
// manager and accountant, changed by owner and manager. Staff weigh and count, and see the review if the owner lets them.

const shop = z.object({ shop: z.string().max(80) });
const byId = shop.extend({ id: z.uuid() });
/** Never below zero, and never more than ten million dollars. */
const Money = z.number().int().min(0).max(1_000_000_000);
const Pounds = z.number().positive().max(100_000);
const Bps = z.number().int().min(0).max(10_000);
const Every = z.enum(["week", "month", "quarter", "year"]);
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Short = z.string().trim().min(1).max(120);
const Maybe = z.string().trim().max(500).nullable();
const Id = z.object({ id: z.string() });
/** Everything a review can ask an owner to do. The same names as `STEPS` in core. */
export const StepKind = z.enum([
  "order_green",
  "sales_tax",
  "income_tax",
  "tax_rate",
  "license",
  "page_date",
  "cash_tight",
  "renewal",
  "season",
  "batch_loss",
  "problem_pattern",
  "quiet_regulars",
  "raise_price",
  "menu_order",
  "two_pound",
  "coffee_set",
  "bill_jumped",
  "make_it_exact",
]);

// ---------------------------------------------------------------------------------------------- the review

export const getWeek = endpoint({
  id: "getWeek",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/week",
  door: "numbers",
  what: "What was kept in a week, where the money went, and three things to do.",
  params: shop,
  query: z.object({ week: Day.optional() }),
  answer: z.object({ start: StartPage, page: WeekPage.nullable() }),
});
export const WeekSoFar = z.object({
  today: Day,
  /** Monday. */
  since: Day,
  /** false: they have told us nothing of their own yet. */
  isStarted: z.boolean(),
  /** Everything that we know already. */
  cents: Cents,
  /** More than in the week before, until the same minute. null: nobody can compare it. */
  more: Cents.nullable(),
  /** Their register and their website count as of then. null: none is connected. */
  asOf: Moment.nullable(),
  /** The one that does not let us in any more, or does not answer. `sourceTrouble` in the words says what to do about it. */
  trouble: z
    .object({
      source: z.enum(["shopify", "square"]),
      why: z.enum(["silent", "signed_out", "left"]),
      since: Moment,
    })
    .nullable(),
  places: z.array(
    z.object({
      place: z.enum(["eightblocks", "website", "counter", "wholesale"]),
      /** null: it comes with the numbers of Monday. */
      cents: Cents.nullable(),
    }),
  ),
  drinks: Cents.nullable(),
  days: z.array(z.object({ on: Day, cents: Cents.nullable(), before: Cents })),
  lastWeek: z.object({ monday: Day, kept: Cents.nullable() }).nullable(),
  /** The lowest day of the bank in the weeks ahead. */
  lowest: z.object({ on: Day, cents: Cents }).nullable(),
  costs: z.object({ month: z.string(), cents: Cents }).nullable(),
  /** What a bag leaves, from the worst to the best. */
  bags: z.object({ from: Cents, until: Cents }).nullable(),
  payout: z.object({ on: Day, cents: Cents }).nullable(),
  /** Papers that wait for a yes. */
  papers: z.number(),
});
export type WeekSoFar = z.infer<typeof WeekSoFar>;

export const getWeekSoFar = endpoint({
  id: "getWeekSoFar",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/so-far",
  door: "numbers",
  what: "What was sold since Monday, place by place, and whether that is more than a week ago at the same time.",
  params: shop,
  answer: WeekSoFar,
});

export const getSharedWeek = endpoint({
  id: "getSharedWeek",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/shared-week",
  door: "member",
  what: "The last review as it was written, for somebody on the team whom the owner lets see it.",
  params: shop,
  answer: z.object({ page: WeekPage.nullable(), prepared: Day.nullable() }),
});
export const getHow = endpoint({
  id: "getHow",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/how",
  door: "numbers",
  what: "A week line by line, and where each number comes from.",
  params: shop,
  query: z.object({ week: Day.optional() }),
  answer: HowPage,
});
export const getMonth = endpoint({
  id: "getMonth",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/month",
  door: "numbers",
  what: "A month against the same one a year before.",
  params: shop,
  query: z.object({ month: Month.optional() }),
  answer: z.object({ page: MonthPage.nullable() }),
});
export const getSales = endpoint({
  id: "getSales",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/sales",
  door: "numbers",
  what: "What was sold, by place, coffee, day and hour.",
  params: shop,
  query: z.object({ weeks: z.enum(["13", "26", "52"]).optional() }),
  answer: z.object({ page: SalesPage.nullable() }),
});
export const getCoffeeNumbers = endpoint({
  id: "getCoffeeNumbers",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/coffees/:id",
  door: "numbers",
  what: "One coffee: what it leaves in a week, at which place, and what people say.",
  params: byId,
  answer: CoffeeNumbers,
});
export const getBags = endpoint({
  id: "getBags",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/bags",
  door: "numbers",
  what: "What each bag leaves, and how many pay for the shop.",
  params: shop,
  answer: BagsPage,
});
export const getRegulars = endpoint({
  id: "getRegulars",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/customers",
  door: "numbers",
  what: "Who comes back. An accountant reads no names.",
  params: shop,
  answer: CustomersPage,
});
export const listOwnCustomers = endpoint({
  id: "listOwnCustomers",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/own-customers",
  door: "manager",
  what: "Everybody from the shop’s own files, for its own list. Nobody whom we brought is in it.",
  params: shop,
  answer: z.object({
    people: z.array(
      z.object({
        name: z.string().nullable(),
        email: z.string(),
        mayWrite: z.boolean(),
        firstOn: Day.nullable(),
        lastOn: Day.nullable(),
        orders: z.number(),
        cents: Cents,
      }),
    ),
  }),
});
export const getRegular = endpoint({
  id: "getRegular",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/customers/:person",
  door: "manager",
  what: "One regular who has gone quiet, before somebody writes to them.",
  params: shop.extend({ person: z.string().max(80) }),
  answer: RegularLook,
});
export const writeToRegular = endpoint({
  id: "writeToRegular",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/customers/:person/message",
  door: "manager",
  what: "One message to a regular who allowed it. At most one in 90 days.",
  params: shop.extend({ person: z.string().max(80) }),
  body: z.object({ body: z.string().trim().min(1).max(1000), withUsual: z.boolean() }),
  answer: Done,
  once: true,
});
export const getHere = endpoint({
  id: "getHere",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/eightblocks",
  door: "numbers",
  what: "What Eight Blocks brought in four weeks, and what it cost.",
  params: shop,
  answer: HerePage,
});
export const getGoal = endpoint({
  id: "getGoal",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/goal",
  door: "numbers",
  what: "The number to reach, and three ways to it.",
  params: shop,
  answer: GoalPage,
});
export const setGoal = endpoint({
  id: "setGoal",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/goal",
  door: "manager",
  what: "Sets the goal, or ends it.",
  params: shop,
  body: z.object({ goal: z.object({ cents: Money.min(100), by: Day }).nullable() }),
  answer: Done,
});
export const answerStep = endpoint({
  id: "answerStep",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/steps",
  door: "manager",
  what: "“I did it”, “Not now”, or taking that back.",
  params: shop,
  body: z.object({
    kind: StepKind,
    about: z.string().max(120),
    answer: z.enum(["done", "not_now"]).nullable(),
    showAgainOn: Day.nullable().optional(),
  }),
  answer: Done,
});
export const saveWeekNote = endpoint({
  id: "saveWeekNote",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/notes",
  door: "manager",
  what: "A note that explains a bump next year. With an id it is changed.",
  params: shop,
  body: z.object({
    id: z.uuid().nullable(),
    on: Day,
    about: NoteAbout,
    body: z.string().trim().min(1).max(500),
    everyYear: z.boolean(),
  }),
  answer: Id,
});
export const deleteWeekNote = endpoint({
  id: "deleteWeekNote",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/notes/:id",
  door: "manager",
  what: "Takes a note away.",
  params: byId,
  answer: Done,
});
export const saveMonthNote = endpoint({
  id: "saveMonthNote",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/month-notes/:month",
  door: "manager",
  what: "What went well in a month, and what to change. Both come back in the next one.",
  params: shop.extend({ month: Month }),
  body: z.object({
    wentWell: z.string().trim().max(1000).nullable(),
    toChange: z.string().trim().max(1000).nullable(),
  }),
  answer: Done,
});
export const listReaders = endpoint({
  id: "listReaders",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/readers",
  door: "manager",
  what: "Who else may read the numbers, to send them a link.",
  params: shop,
  answer: z.object({
    people: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        role: z.enum(["owner", "manager", "staff", "accountant"]),
      }),
    ),
  }),
});
export const shareNumbers = endpoint({
  id: "shareNumbers",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/share",
  door: "manager",
  what: "An email with a link to a week, a month or a year. It holds no amount.",
  params: shop,
  body: z.object({
    what: z.enum(["week", "month", "year"]),
    key: z.string().max(10),
    to: z.string().max(80),
  }),
  answer: Done,
  once: true,
});

// ---------------------------------------------------------------------------------------------- the plan

export const getAhead = endpoint({
  id: "getAhead",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead",
  door: "numbers",
  what: "Ten weeks on one page: bags, green, the bank, and fixed days.",
  params: shop,
  answer: AheadPage,
});
export const makeCalendar = endpoint({
  id: "makeCalendar",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/calendar",
  door: "numbers",
  what: "An address for a calendar program. A new one ends the one before.",
  params: shop,
  answer: z.object({ token: z.string() }),
});
export const readCalendar = endpoint({
  id: "readCalendar",
  method: "GET",
  path: "/v1/calendars/:token",
  door: "everybody",
  what: "The days of the plan for a calendar program: dates and names, never an amount.",
  params: z.object({ token: z.string().min(20).max(100) }),
  answer: z.object({
    shop: z.string(),
    slug: z.string(),
    days: z.array(z.object({ on: Day, what: z.string(), name: z.string() })),
    at: z.iso.datetime(),
  }),
});
export const getRoasting = endpoint({
  id: "getRoasting",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead/roasting",
  door: "numbers",
  what: "How many bags to expect, and what to roast next.",
  params: shop,
  answer: RoastingPage,
});
const Event = z.object({
  from: Day,
  until: Day.nullable(),
  again: z.enum(["once", "every_week", "every_month", "every_year"]),
  extraBags: z.number().int().min(-5000).max(5000),
  coffeeId: z.uuid().nullable(),
});
export const tryEvent = endpoint({
  id: "tryEvent",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/events/effect",
  door: "manager",
  what: "What an event changes, before it is saved.",
  params: shop,
  body: Event,
  answer: z.object({ effect: EventEffect.nullable() }),
});
export const saveEvent = endpoint({
  id: "saveEvent",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/events",
  door: "manager",
  what: "Something only the shop knows: a market, a holiday, a new café. With an id it is changed.",
  params: shop,
  body: Event.extend({ id: z.uuid().nullable(), name: Short }),
  answer: Id,
});
export const deleteEvent = endpoint({
  id: "deleteEvent",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/events/:id",
  door: "manager",
  what: "Takes an event out of the plan.",
  params: byId,
  answer: Done,
});
export const getCash = endpoint({
  id: "getCash",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead/cash",
  door: "numbers",
  what: "The bank, day by day, and the one change that helps most.",
  params: shop,
  answer: CashPage,
});
export const setBalance = endpoint({
  id: "setBalance",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/balance",
  door: "manager",
  what: "What is in the bank this morning.",
  params: shop,
  body: z.object({ cents: Money }),
  answer: Done,
});
export const getWhatIf = endpoint({
  id: "getWhatIf",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead/what-if",
  door: "numbers",
  what: "A usual week. The page moves its parts by itself.",
  params: shop,
  answer: z.object({ base: WhatIfBase.nullable(), now: WhatIfNow.nullable() }),
});
export const getSeasons = endpoint({
  id: "getSeasons",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead/seasons",
  door: "numbers",
  what: "Last year, month by month, and the dates to get ready for this one.",
  params: shop,
  answer: SeasonsPage,
});

// ---------------------------------------------------------------------------------------------- green and the roaster

export const getGreen = endpoint({
  id: "getGreen",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green",
  door: "numbers",
  what: "How long each green coffee lasts, and what to order next.",
  params: shop,
  answer: GreenPage,
});
export const getGreenOrder = endpoint({
  id: "getGreenOrder",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green/order",
  door: "numbers",
  what: "One order to one importer, with the text for the email.",
  params: shop,
  query: z.object({
    supplier: z.uuid().optional(),
    lot: z.uuid().optional(),
    /** "lot:3,lot:2": another number of bags. */
    bags: z.string().max(600).optional(),
  }),
  answer: GreenOrderPage,
});
export const greenOrdered = endpoint({
  id: "greenOrdered",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/green/orders",
  door: "manager",
  what: "“I ordered it.” From now on it is on its way.",
  params: shop,
  body: z.object({
    lines: z
      .array(z.object({ lotId: z.uuid(), bags: z.number().int().min(1).max(200) }))
      .min(1)
      .max(20),
    arrives: Day,
  }),
  answer: Done,
  once: true,
});
export const greenNotComing = endpoint({
  id: "greenNotComing",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/green/orders/:id",
  door: "manager",
  what: "An order that never came, or was called off.",
  params: byId,
  answer: Done,
});
export const getArrived = endpoint({
  id: "getArrived",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green/arrived",
  door: "manager",
  what: "What the form “Green arrived” knows already.",
  params: shop,
  answer: ArrivedPage,
});
export const greenArrived = endpoint({
  id: "greenArrived",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/green/arrived",
  door: "manager",
  what: "Green stands in the shop. The delivery is a part of the price of each pound.",
  params: shop,
  body: z.object({
    purchaseId: z.uuid().nullable(),
    lotId: z.uuid().nullable(),
    name: Short.optional(),
    supplierId: z.uuid().nullable(),
    supplierName: z.string().trim().max(120).optional(),
    pounds: Pounds,
    centsPerLb: Money.min(1).max(100_000),
    deliveryCents: Money,
    on: Day,
    code: z.string().trim().max(60).nullable(),
    receiptId: z.uuid().nullable(),
    paid: z.boolean(),
  }),
  answer: z.object({ lotId: z.string(), centsPerLb: Cents }),
  once: true,
});
export const getGreenCount = endpoint({
  id: "getGreenCount",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green/count",
  door: "member",
  what: "The shelf by the books, to count it. Staff see the names only.",
  params: shop,
  answer: CountPage,
});
export const countGreen = endpoint({
  id: "countGreen",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/green/count",
  door: "staff",
  evenOld: true,
  what: "What is really on the shelf. After this every plan is right again.",
  params: shop,
  body: z.object({
    counts: z
      .array(z.object({ lotId: z.uuid(), pounds: z.number().min(0).max(100_000) }))
      .min(1)
      .max(200),
  }),
  answer: Done,
});
export const getLot = endpoint({
  id: "getLot",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green/lots/:id",
  door: "numbers",
  what: "One green coffee: what is there, what it cost, where it went.",
  params: byId,
  answer: LotPage,
});
export const saveLot = endpoint({
  id: "saveLot",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/green/lots/:id",
  door: "manager",
  what: "The size of its bags, the days to spare, who sells it, and “there is no more of it”.",
  params: byId,
  body: z.object({
    name: Short,
    code: z.string().trim().max(60).nullable(),
    harvest: z.string().trim().max(60).nullable(),
    bagLb: z.number().positive().max(2000),
    safetyDays: z.number().int().min(0).max(60),
    isLast: z.boolean(),
    closed: z.boolean(),
    supplier: z
      .object({
        id: z.uuid().nullable(),
        name: Short,
        contact: z.string().trim().max(80).nullable(),
        email: z.string().trim().toLowerCase().pipe(z.email().max(200)).nullable(),
        leadDays: z.number().int().min(0).max(120),
        payWhen: z.enum(["on_order", "on_arrival", "net_15", "net_30"]),
      })
      .nullable(),
  }),
  answer: Done,
});
export const getRoastLog = endpoint({
  id: "getRoastLog",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/batches",
  door: "member",
  what: "Every batch: green in, roasted out, and the one that lost too much.",
  params: shop,
  query: z.object({ coffee: z.uuid().optional() }),
  answer: LogPage,
});
export const getScale = endpoint({
  id: "getScale",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/batches/next",
  door: "staff",
  what: "What can be put on the scale today, with the number of its next batch.",
  params: shop,
  answer: WeighPage,
});
export const weighBatch = endpoint({
  id: "weighBatch",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/batches",
  door: "staff",
  evenOld: true,
  what: "Green in, roasted out. Says at once if it lost too much.",
  params: shop,
  body: z.object({
    coffeeId: z.uuid(),
    roastId: z.uuid().nullable(),
    number: z.number().int().min(1).max(500),
    greenLb: Pounds.max(5000),
    roastedLb: Pounds.max(5000),
    note: Maybe,
  }),
  answer: z.object({ id: z.string(), lossBps: z.number(), tooMuch: z.boolean() }),
});
export const noteBatch = endpoint({
  id: "noteBatch",
  method: "PATCH",
  path: "/v1/roaster/:shop/numbers/batches/:id",
  door: "staff",
  evenOld: true,
  what: "Why this batch was different.",
  params: byId,
  body: z.object({ note: z.string().trim().min(1).max(500) }),
  answer: Done,
});

// ---------------------------------------------------------------------------------------------- costs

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

// ---------------------------------------------------------------------------------------------- tax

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
  what: "Somebody who does not buy any more.",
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

// ---------------------------------------------------------------------------------------------- the set-up

export const getStart = endpoint({
  id: "getStart",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/start",
  door: "numbers",
  what: "How far the set-up has come.",
  params: shop,
  answer: StartPage,
});
export const getFirstAnswer = endpoint({
  id: "getFirstAnswer",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/start/answer",
  door: "numbers",
  what: "What was kept last week, and how exact it is.",
  params: shop,
  answer: z.object({ answer: FirstAnswer.nullable() }),
});
export const getBeans = endpoint({
  id: "getBeans",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/start/beans",
  door: "numbers",
  what: "What green costs, what the roaster takes, what a bag costs.",
  params: shop,
  answer: BeansPage,
});
export const saveBeans = endpoint({
  id: "saveBeans",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/start/beans",
  door: "manager",
  what: "Saves them. What was not touched stays a usual number.",
  params: shop,
  body: z.object({
    coffees: z
      .array(
        z.object({
          id: z.uuid(),
          lossBps: Bps.max(4000).optional(),
          centsPerLb: Money.min(1).max(100_000).optional(),
        }),
      )
      .max(300),
    lots: z.array(z.object({ id: z.uuid(), centsPerLb: Money.min(1).max(100_000) })).max(300),
    packaging: z.array(z.object({ grams: z.number().int().positive(), cents: Money.max(10_000) })).max(50),
  }),
  answer: Done,
});
export const saveBlend = endpoint({
  id: "saveBlend",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/coffees/:id/made-of",
  door: "manager",
  what: "What a coffee is made of. The parts are one hundred percent.",
  params: byId,
  body: z.object({
    parts: z
      .array(
        z.object({
          lotId: z.uuid().nullable(),
          name: z.string().trim().max(120),
          percent: z.number().int().min(1).max(100),
        }),
      )
      .min(1)
      .max(8),
  }),
  answer: Done,
});
export const getShopCosts = endpoint({
  id: "getShopCosts",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/start/shop",
  door: "numbers",
  what: "Rent, wages, power.",
  params: shop,
  answer: ShopCostsPage,
});
export const saveShopCosts = endpoint({
  id: "saveShopCosts",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/start/shop",
  door: "manager",
  what: "Saves them. An empty row takes a cost away.",
  params: shop,
  body: z.object({
    rows: z
      .array(
        z.object({
          category: z.enum([
            "rent",
            "wages",
            "power_gas",
            "insurance",
            "software",
            "phone_internet",
            "accountant",
            "other",
          ]),
          cents: Money.nullable(),
          every: Every,
        }),
      )
      .max(8),
  }),
  answer: Done,
});
export const getTypedWeek = endpoint({
  id: "getTypedWeek",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/typed-week",
  door: "numbers",
  what: "A week in a few numbers, with what is known already.",
  params: shop,
  query: z.object({ week: Day.optional() }),
  answer: WeekToType,
});
export const saveTypedWeek = endpoint({
  id: "saveTypedWeek",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/typed-week/:week",
  door: "manager",
  what: "Saves them. Twice or half of what is usual: it asks once (are_you_sure).",
  params: shop.extend({ week: Day }),
  body: z.object({
    places: z.partialRecord(OwnPlace, Money.nullable()),
    drinks: Money.nullable().optional(),
    goods: Money.nullable().optional(),
    balance: Money.nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    notSoldLb: z.number().min(0).max(5000).nullable().optional(),
    sellsDrinks: z.boolean().optional(),
    drinksCostBps: Bps.optional(),
    sure: z.boolean().optional(),
  }),
  answer: Done,
});
export const soldNothing = endpoint({
  id: "soldNothing",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/nothing-sold",
  door: "manager",
  what: "“We were closed.” A zero is a number, too.",
  params: shop,
  body: z.object({
    place: OwnPlace,
    week: Day.optional(),
    days: z.array(Day).max(100).optional(),
  }),
  answer: Done,
});
export const getSources = endpoint({
  id: "getSources",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/sources",
  door: "numbers",
  what: "Where the numbers come from, and what a sale costs at each place.",
  params: shop,
  answer: ConnectPage.extend({
    costsAddress: z.string().nullable(),
    /** Which of them can be connected at all by now. */
    /** For Shopify a shop makes a key itself. For these two somebody has to let us in first. */
    canConnect: z.object({ square: z.boolean(), bank: z.boolean() }),
  }),
});
export const saveRates = endpoint({
  id: "saveRates",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/rates",
  door: "manager",
  what: "What a card costs, a box, free postage, and what cafés pay.",
  params: shop,
  body: z.object({
    counter: z.object({ rateBps: Bps.max(2000), fixed: Money.max(500) }),
    website: z.object({ rateBps: Bps.max(2000), fixed: Money.max(500) }),
    box: Money.max(10_000),
    freePostage: Money.max(20_000),
    wholesale: z
      .object({
        centsPerLb: Money.min(1).max(100_000).nullable(),
        bagLb: z.number().positive().max(200),
        bagCents: Money.max(10_000).nullable(),
      })
      .optional(),
  }),
  answer: Done,
});
export const saveNumbersSetting = endpoint({
  id: "saveNumbersSetting",
  method: "PATCH",
  path: "/v1/roaster/:shop/numbers/setting",
  door: "manager",
  what: "The floor for the bank, the part for income tax, how often the state wants a return.",
  params: shop,
  body: z.object({
    cashFloor: Money.optional(),
    incomeTaxBps: Bps.max(6000).nullable().optional(),
    salesTaxEvery: z.enum(["month", "quarter", "year"]).nullable().optional(),
  }),
  answer: Done,
});
export const letUsLook = endpoint({
  id: "letUsLook",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/let-us-look",
  door: "owner",
  what: "Lets one of us see these numbers until tonight, or ends it.",
  params: shop,
  body: z.object({ yes: z.boolean() }),
  answer: z.object({ until: z.iso.datetime().nullable() }),
});
export const getAlertsAbout = endpoint({
  id: "getAlertsAbout",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/alerts-about",
  door: "numbers",
  what: "Who gets the review, and the floor of the bank.",
  params: shop,
  answer: AlertsAbout,
});

// ---------------------------------------------------------------------------------------------- files

export const sendNumbersFile = endpoint({
  id: "sendNumbersFile",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/files",
  door: "manager",
  what: "A file from a store, a register or a roasting program, as it is. Up to 20 MB.",
  params: shop,
  query: z.object({
    kind: z.enum(["sales", "roast_log"]),
    place: OwnPlace.optional(),
    name: z.string().max(300),
  }),
  answer: Id,
});
export const getNumbersFile = endpoint({
  id: "getNumbersFile",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/files/:id",
  door: "manager",
  what: "What is in a file, before anything of it counts.",
  params: byId,
  answer: FilePage,
});
export const setFileColumns = endpoint({
  id: "setFileColumns",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/files/:id/columns",
  door: "manager",
  what: "“Created at” is the date. An empty title: the file has no such column.",
  params: byId,
  body: z.object({ columns: z.record(z.string().max(40), z.string().max(300)) }),
  answer: Done,
});
/** What a name in a file is for us. */
export const NameMeans = z.discriminatedUnion("as", [
  z.object({
    as: z.literal("coffee"),
    coffeeId: z.uuid().nullable(),
    grams: z.number().int().positive().max(50_000).nullable(),
  }),
  z.object({ as: z.enum(["goods", "drinks_and_food", "leave_out"]) }),
]);
export type NameMeans = z.infer<typeof NameMeans>;
export const bringFile = endpoint({
  id: "bringFile",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/files/:id/bring",
  door: "manager",
  what: "Everything in it that is not here yet. The same order never counts twice.",
  params: byId,
  body: z.object({ names: z.record(z.string().max(400), NameMeans), people: z.boolean() }),
  answer: z.object({ brought: z.number(), week: Day.nullable() }),
});
export const dropFile = endpoint({
  id: "dropFile",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/files/:id",
  door: "manager",
  what: "Forgets a file that was not brought in.",
  params: byId,
  answer: Done,
});
