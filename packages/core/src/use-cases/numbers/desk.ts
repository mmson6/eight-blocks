import type { PayWhen } from "../../business/bank";
import type { CostKind } from "../../business/costs";
import type { Facts, OwnPlace, SoldWhat } from "../../business/facts";
import type { DaysOff, PlanEvent } from "../../business/outlook";
import type { PersonOfShop, Purchase } from "../../business/people";
import type { FileOrder, NameMeans, SalesSource } from "../../business/sales-file";
import type { StepAnswer, StepKind } from "../../business/steps";
import type { SalesTaxRules } from "../../business/tax";
import type { TaxRate } from "../../pricing/tax-rate";
import type { Cents } from "../../shared/money";
import type { FilesEvery } from "../../shared/period";
import type { PlainDate } from "../../shared/plain-date";
import type { Sheet } from "../../shared/sheet";
import type { SoldUntil } from "./so-far";

// What lies on the owner's desk: everything typed, counted and decided for the pages 15 to 18. The book is opened from
// `Facts`; this is the rest, row by row, as the pages show and change it.

export interface NumbersSetting {
  /** Null: nobody has begun. */
  readonly startedOn: PlainDate | null;
  readonly startDone: boolean;
  readonly cashFloor: Cents;
  readonly incomeTaxBps: number | null;
  readonly salesTaxEvery: FilesEvery | null;
  readonly wholesaleLb: Cents | null;
  readonly wholesaleBagLb: number;
  readonly wholesaleBag: Cents | null;
  readonly sellsDrinks: boolean;
  readonly drinksCostBps: number;
}
/** Pages look back two years at most. The folder of an older year, and everything there is, ask for more. */
export interface FarBack {
  readonly since: PlainDate;
  /** Sales day by day, however old they are. Else older ones come week by week. */
  readonly byDay: boolean;
}
export interface SupplierRow {
  readonly id: string;
  readonly name: string;
  readonly contact: string | null;
  readonly email: string | null;
  readonly leadDays: number;
  readonly payWhen: PayWhen;
}
export interface LotRow {
  readonly id: string;
  readonly supplierId: string | null;
  readonly name: string;
  readonly code: string | null;
  readonly harvest: string | null;
  readonly bagLb: number;
  readonly safetyDays: number;
  readonly isLast: boolean;
  readonly closed: boolean;
}
export interface GreenBought {
  readonly id: string;
  readonly lotId: string;
  readonly pounds: number;
  readonly centsPerLb: Cents;
  readonly orderedOn: PlainDate | null;
  readonly expectedOn: PlainDate | null;
  readonly arrivedOn: PlainDate | null;
  /** It is there, and what it cost is still missing. */
  readonly needsPrice?: boolean;
  /** Whoever unloaded it. */
  readonly saidBy?: string | null;
}
export interface GreenCounted {
  readonly lotId: string;
  readonly on: PlainDate;
  readonly pounds: number;
  readonly books: number | null;
}
export interface GreenOnItsWay {
  readonly id: string;
  readonly lotId: string;
  readonly name: string;
  readonly pounds: number;
  readonly bagLb: number;
  readonly orderedOn: PlainDate | null;
  readonly expectedOn: PlainDate | null;
  readonly from: string | null;
}
export interface BatchRow {
  readonly id: string;
  readonly coffeeId: string;
  readonly on: PlainDate;
  /** Minutes after midnight at the shop. */
  readonly at: number;
  readonly number: number;
  readonly greenLb: number;
  readonly roastedLb: number;
  readonly note: string | null;
  readonly fromFile: boolean;
  readonly roastId: string | null;
  /** Whoever weighed it. */
  readonly by: string;
  readonly because: BatchBecause | null;
  /** None of it is packed. */
  readonly gotAway: boolean;
  /** Somebody has corrected it. That is what stood there before. */
  readonly was: { readonly greenLb: number; readonly roastedLb: number } | null;
}
/** Why a batch lost more than usual (roasters 4.5). */
export type BatchBecause = "darker" | "scale" | "got_away";
export interface RegularRow {
  readonly id: string;
  readonly name: string;
  readonly category: CostKind;
  readonly amount: Cents;
  readonly every: "week" | "month" | "quarter" | "year";
  readonly nextOn: PlainDate;
  readonly startsOn: PlainDate | null;
  readonly endedOn: PlainDate | null;
  readonly typedOn: PlainDate;
}
export interface ExpenseRow {
  readonly id: string;
  readonly paidOn: PlainDate;
  readonly paidTo: string;
  readonly category: CostKind;
  readonly amount: Cents;
  readonly note: string | null;
  readonly lastsYears: number | null;
  readonly regularId: string | null;
  readonly receiptId: string | null;
}
/** What a computer read from a picture. Every part can be missing. The sums are in the money of the paper: see `currency`. */
export interface ReceiptWords {
  readonly paidTo: string | null;
  readonly paidOn: PlainDate | null;
  readonly amount: Cents | null;
  /** A second amount that could be the total. */
  readonly orAmount: Cents | null;
  readonly category: CostKind | null;
  /** Null: dollars. "EUR": no sum on it is a number of dollars, so we ask how many left the bank. */
  readonly currency: string | null;
  readonly isReceipt: boolean;
  /** Pounds and price of green, when it is an invoice for it. */
  readonly green: readonly { readonly name: string; readonly pounds: number; readonly centsPerLb: Cents }[];
}
export interface ReceiptRow {
  readonly id: string;
  readonly fileKey: string;
  readonly cameBy: "photo" | "email" | "upload";
  readonly from: string | null;
  readonly words: ReceiptWords;
  readonly on: PlainDate;
}
export interface FilingRow {
  readonly from: PlainDate;
  readonly until: PlainDate;
  readonly dueOn: PlainDate;
  readonly filedOn: PlainDate | null;
  readonly paid: Cents | null;
  readonly confirmation: string | null;
  /** The lines as they were shown that day. */
  readonly sheet: Readonly<Record<string, number>>;
}
export interface AsideRow {
  readonly kind: "put_aside" | "paid";
  readonly on: PlainDate;
  readonly amount: Cents;
  readonly forDue: PlainDate | null;
}
export interface BuyerRow {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly sellsItOn: boolean;
  readonly certificate: "missing" | "asked" | "have";
  readonly certificateFrom: PlainDate | null;
  readonly hasPaper: boolean;
  /** What went to them, by the first day of the period. Only for those who drink it. */
  readonly bought: ReadonlyMap<PlainDate, Cents>;
}
export interface NoteRow {
  readonly id: string;
  readonly on: PlainDate;
  readonly about: NoteAbout;
  readonly body: string;
  readonly everyYear: boolean;
}
export type NoteAbout = "weather" | "price" | "event" | "holiday" | "broken" | "other";
export interface StepRow extends StepAnswer {
  readonly week: PlainDate;
}
export interface FileRow {
  readonly id: string;
  readonly kind: "sales" | "roast_log";
  readonly place: OwnPlace | null;
  readonly name: string;
  readonly on: PlainDate;
  readonly coversUntil: PlainDate | null;
}

export interface BusinessMonth {
  readonly month: string;
  readonly company: string;
  readonly accountId: string;
  readonly certificateFrom: PlainDate | null;
  /** Sales tax was on it: they drink the coffee, or no certificate counted that day. */
  readonly taxed: boolean;
  /** We send this tax to the state, so it is nothing for the form of the shop. */
  readonly weFile: boolean;
  readonly amount: Cents;
}
export interface BusinessOwes {
  readonly number: string;
  readonly company: string;
  readonly dueOn: PlainDate;
  /** It is paid here, and comes with a payout. */
  readonly isOurs: boolean;
  readonly amount: Cents;
}
export interface Desk {
  readonly setting: NumbersSetting;
  readonly suppliers: readonly SupplierRow[];
  readonly lots: readonly LotRow[];
  readonly bought: readonly GreenBought[];
  readonly counted: readonly GreenCounted[];
  /** The newest first. */
  readonly batches: readonly BatchRow[];
  /** The first day of which they told us anything. */
  readonly oldest: PlainDate | null;
  readonly regular: readonly RegularRow[];
  /** The newest first. */
  readonly expenses: readonly ExpenseRow[];
  /** Pictures that wait for a yes. */
  readonly receipts: readonly ReceiptRow[];
  readonly balance: { readonly on: PlainDate; readonly amount: Cents; readonly by: string } | null;
  readonly filings: readonly FilingRow[];
  readonly asides: readonly AsideRow[];
  readonly years: readonly {
    readonly year: number;
    readonly miles: number | null;
    readonly homeOffice: number | null;
  }[];
  readonly buyers: readonly BuyerRow[];
  /** Cafés and offices that order here (docs/WHOLESALE.md): what each bought in a month, and what is still owed. */
  readonly business: {
    readonly months: readonly BusinessMonth[];
    readonly bills: readonly BusinessOwes[];
  };
  readonly events: readonly PlanEvent[];
  readonly notes: readonly NoteRow[];
  readonly goal: { readonly amount: Cents; readonly by: PlainDate; readonly since: PlainDate } | null;
  readonly monthNotes: readonly {
    readonly month: string;
    readonly wentWell: string | null;
    readonly toChange: string | null;
  }[];
  readonly steps: readonly StepRow[];
  /** What was typed for a place, the newest first. */
  readonly typed: readonly {
    readonly place: OwnPlace;
    readonly what: SoldWhat;
    readonly from: PlainDate;
    readonly until: PlainDate;
    readonly amount: Cents;
    readonly on: PlainDate;
  }[];
  readonly files: readonly FileRow[];
  /** Bags of an earlier year, counted once on its last day. */
  readonly shelf: readonly { readonly sizeId: string; readonly on: PlainDate; readonly bags: number }[];
}

/** A file with orders or roasts, until everything in it is here. */
export interface BusinessFile {
  readonly id: string;
  readonly kind: "sales" | "roast_log";
  readonly place: OwnPlace | null;
  readonly source: SalesSource;
  readonly name: string;
  readonly on: PlainDate;
  /** Null: it is done, and its lines are gone. */
  readonly sheet: Sheet | null;
  readonly brought: number;
  /** Not a file at all: orders from a connected store with names that nobody has explained yet (Web 18.6). */
  readonly pulled: { readonly connectionId: string; readonly orders: readonly FileOrder[] } | null;
}
/** What the shop said about a file last time. */
export interface FileMemory {
  /** The title of the column for each meaning. */
  readonly columns: Readonly<Record<string, string>>;
  readonly names: Readonly<Record<string, NameMeans>>;
}
export interface BroughtOrder {
  readonly id: string;
  readonly at: Date;
  readonly cents: Cents;
  readonly person: {
    readonly email: string;
    readonly name: string | null;
    readonly mayWrite: boolean;
  } | null;
  readonly mailed: boolean;
  readonly freePostage: boolean;
  readonly lines: readonly {
    readonly coffeeId: string | null;
    readonly name: string;
    readonly what: SoldWhat;
    readonly grams: number | null;
    readonly quantity: number;
    readonly cents: Cents;
  }[];
}
/** Somebody who may get one message. */
export interface RegularAddress {
  readonly ownCustomerId: string | null;
  readonly userId: string | null;
  readonly email: string;
  readonly name: string | null;
}

export interface StartedShop {
  readonly id: string;
  readonly timeZone: string;
  /** The last week that has a review. */
  readonly reviewed: PlainDate | null;
  /** When somebody last typed a number or sent a file. */
  readonly changedAt: Date | null;
}
/** One line of the shop's own list of customers. */
/** What an owner takes along from here, when they sell the roastery or stop. No customer is in it. */
export interface SellsHere {
  readonly orders: readonly {
    readonly number: string;
    readonly orderedOn: PlainDate;
    /** Picked up, or given to the mail. */
    readonly outOn: PlainDate | null;
    readonly get: "pickup" | "shipping";
    readonly status: string;
    readonly coffee: string;
    readonly price: Cents;
    readonly commission: Cents;
    readonly cardFee: Cents;
    readonly tax: Cents;
    /** The day on which its money was at the bank. */
    readonly paidOn: PlainDate | null;
  }[];
  readonly payouts: readonly {
    readonly kind: "sales" | "sales_tax";
    readonly from: PlainDate;
    readonly until: PlainDate;
    readonly amount: Cents;
    readonly arrivesOn: PlainDate;
    readonly status: "planned" | "sent" | "paid" | "failed";
  }[];
  readonly coffees: readonly {
    readonly name: string;
    readonly size: string;
    readonly price: Cents;
    readonly isOnSale: boolean;
    readonly notes: readonly string[];
    readonly origin: string | null;
    readonly producer: string | null;
    readonly process: string | null;
    readonly variety: string | null;
  }[];
}

export interface OwnCustomerLine {
  readonly name: string | null;
  readonly email: string;
  readonly mayWrite: boolean;
  readonly firstOn: PlainDate | null;
  readonly lastOn: PlainDate | null;
  readonly orders: number;
  readonly cents: Cents;
}
/** What the job tells the worker (docs/JOBS_AND_MESSAGES.md, part 3). */
export type NumbersNews =
  | "week_ready"
  | "month_ready"
  | "number_missing"
  | "order_green"
  | "tax_date"
  | "cash_low"
  | "source_stopped"
  | "invoice_came";

/** What the pages need to know about the shop itself. */
export interface NumbersShop {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly timeZone: string;
  readonly address: string | null;
  readonly town: string;
  readonly region: string;
  readonly openDays: readonly number[];
  readonly daysOff: readonly DaysOff[];
  /** Weekdays on which they roast. */
  readonly roastDays: readonly number[];
  readonly machine: {
    readonly largestLb: number;
    readonly smallestLb: number;
    readonly batchesADay: number;
  } | null;
  /** From us, on their way to the bank or planned. */
  readonly payouts: readonly {
    readonly on: PlainDate;
    readonly cents: Cents;
    readonly kind: "sales" | "sales_tax";
  }[];
  readonly licenseEndsOn: PlainDate | null;
  readonly taxFiledBy: "roastery" | "eightblocks";
  readonly tax: {
    readonly rules: SalesTaxRules;
    readonly form: string;
    readonly site: string;
    readonly siteUrl: string;
    readonly resaleForm: string;
    readonly lines: Readonly<Record<string, string>>;
    readonly marketplaceFrom: Cents;
  } | null;
  readonly taxRates: readonly TaxRate[];
  readonly taxNote: string | null;
  /** Coffees and sets on the page, in its order. */
  readonly page: readonly {
    readonly id: string;
    readonly name: string;
    readonly photo: string | null;
    readonly isSet: boolean;
    readonly until: PlainDate | null;
  }[];
  readonly priceChanges: readonly {
    readonly coffeeId: string;
    readonly grams: number;
    readonly from: Cents;
    readonly to: Cents;
    readonly on: PlainDate;
  }[];
  readonly movedRoasts: readonly { readonly from: PlainDate; readonly to: PlainDate }[];
  readonly mistakes: readonly { readonly problem: string; readonly count: number; readonly cents: Cents }[];
  /** What a card costs on Eight Blocks, and our commission for this shop. */
  readonly here: {
    readonly rateBps: number;
    readonly fixed: Cents;
    readonly firstBps: number;
    readonly againBps: number;
    readonly isPartner: boolean;
  };
}
/** Somebody on the team who may read the numbers. */
export interface Reader {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly role: "owner" | "manager" | "staff" | "accountant";
}

export interface HereOrder {
  readonly on: PlainDate;
  readonly by: "own" | "first" | "again";
  readonly coffee: Cents;
  readonly commission: Cents;
  readonly person: string;
}
export interface TasteTotal {
  readonly coffeeId: string;
  readonly answers: number;
  readonly again: number;
  readonly tooSour: number;
  readonly tooBitter: number;
  readonly tooDark: number;
  readonly tooLight: number;
  readonly tastedOld: number;
}
/** What was sold here and paid in a period: that is what a state's form asks for. */
export interface PaidHere {
  readonly month: string;
  readonly coffee: Cents;
  /** Of a shop that only ships. */
  readonly taxedPostage: Cents;
  readonly tax: Cents;
  readonly filedBy: "roastery" | "eightblocks";
}

export interface RoastDayAhead {
  readonly id: string;
  readonly on: PlainDate;
  /** Coffees that belong to this day, with what is ordered in grams: here, and typed for their other places. */
  readonly coffees: readonly {
    readonly coffeeId: string;
    readonly here: number;
    readonly website: number;
    readonly wholesale: number;
    readonly shelf: number;
  }[];
}
export interface ReadReview {
  readonly week: PlainDate;
  readonly edition: number;
  readonly kept: Cents;
  readonly preparedAt: Date;
}

/** Reads and writes the numbers of one shop. The database lets in only whoever may see them. */
export interface Numbers {
  facts(shopId: string, today: PlainDate, timeZone: string, far?: FarBack): Promise<Facts>;
  shop(shopId: string): Promise<NumbersShop>;
  desk(shopId: string, timeZone: string, far?: FarBack): Promise<Desk>;
  readers(shopId: string): Promise<readonly Reader[]>;
  people(
    shopId: string,
    since: PlainDate,
    timeZone: string,
  ): Promise<{
    readonly purchases: readonly Purchase[];
    readonly persons: ReadonlyMap<string, PersonOfShop>;
  }>;
  /** Bags over the counter by weekday and hour, all of these days together. Only from files with times. */
  hours(
    shopId: string,
    from: PlainDate,
    until: PlainDate,
    timeZone: string,
  ): Promise<readonly { readonly weekday: number; readonly hour: number; readonly bags: number }[]>;
  taste(shopId: string): Promise<readonly TasteTotal[]>;
  hereOrders(shopId: string, since: PlainDate, until: PlainDate): Promise<readonly HereOrder[]>;
  paidHere(shopId: string, from: PlainDate, until: PlainDate): Promise<readonly PaidHere[]>;
  /** Days on which something was sold at one of their own places. */
  soldDays(
    shopId: string,
    place: OwnPlace,
    from: PlainDate,
    until: PlainDate,
    timeZone: string,
  ): Promise<readonly PlainDate[]>;
  reviews(shopId: string): Promise<readonly ReadReview[]>;
  /** The next roasts, and what is ordered in each. */
  roastsAhead(shopId: string, from: PlainDate): Promise<readonly RoastDayAhead[]>;

  start(shopId: string, at: Date): Promise<void>;
  setting(shopId: string, set: Partial<Omit<NumbersSetting, "startedOn">>, at: Date): Promise<void>;
  rate(
    shopId: string,
    place: "counter" | "website",
    rate: {
      readonly rateBps: number;
      readonly fixed: Cents;
      readonly box: Cents;
      readonly freePostage: Cents;
    },
    at: Date,
  ): Promise<void>;
  loss(shopId: string, coffeeId: string, lossBps: number, from: "typed" | "weighed", at: Date): Promise<void>;
  /** What a pound costs from this day on. How many pounds came, nobody said. */
  price(shopId: string, lotId: string, centsPerLb: Cents, on: PlainDate, by: string, at: Date): Promise<void>;
  packaging(shopId: string, sizeId: string, amount: Cents, at: Date): Promise<void>;
  /** One number for a place and some days. What was typed for these days before is gone. */
  total(
    shopId: string,
    t: {
      readonly place: OwnPlace;
      readonly what: SoldWhat;
      readonly from: PlainDate;
      readonly until: PlainDate;
      readonly amount: Cents;
    },
    by: string,
    at: Date,
  ): Promise<void>;
  forgetTotals(
    shopId: string,
    place: OwnPlace,
    what: SoldWhat,
    from: PlainDate,
    until: PlainDate,
  ): Promise<void>;
  balance(shopId: string, on: PlainDate, amount: Cents, by: string): Promise<void>;
  notSold(
    shopId: string,
    row: {
      readonly on: PlainDate;
      readonly coffeeId: string | null;
      readonly pounds: number;
      readonly because: "tasting" | "gift" | "burnt" | "too_old" | "other";
    },
    by: string,
    at: Date,
  ): Promise<void>;

  saveSupplier(
    shopId: string,
    s: Omit<SupplierRow, "id"> & { readonly id: string | null },
    at: Date,
  ): Promise<string>;
  saveLot(
    shopId: string,
    lot: Omit<LotRow, "id"> & { readonly id: string | null },
    at: Date,
  ): Promise<string>;
  /** What a coffee is made of. The parts are one whole. */
  madeOf(
    shopId: string,
    coffeeId: string,
    parts: readonly { readonly lotId: string; readonly shareBps: number }[],
  ): Promise<void>;
  buy(
    shopId: string,
    b: Omit<GreenBought, "id" | "needsPrice" | "saidBy"> & {
      readonly id: string | null;
      readonly receiptId: string | null;
      /** It was typed wrong before. */
      readonly corrected?: true;
    },
    by: string,
    at: Date,
  ): Promise<string>;
  forgetPurchase(shopId: string, id: string): Promise<void>;
  count(
    shopId: string,
    counts: readonly { readonly lotId: string; readonly pounds: number; readonly books: number | null }[],
    by: string,
    at: Date,
  ): Promise<void>;
  countShelf(
    shopId: string,
    on: PlainDate,
    counts: readonly { readonly sizeId: string; readonly bags: number }[],
    by: string,
  ): Promise<void>;
  /** Null: this batch of this roast is weighed already. */
  addBatch(
    shopId: string,
    b: {
      readonly coffeeId: string;
      readonly roastId: string | null;
      readonly number: number;
      readonly at: Date;
      readonly greenLb: number;
      readonly roastedLb: number;
      readonly note: string | null;
      readonly externalId: string | null;
    },
    by: string,
    at: Date,
  ): Promise<string | null>;
  noteBatch(shopId: string, id: string, note: string): Promise<void>;
  /** Other weights, or a reason. The first ones stay readable. */
  correctBatch(
    shopId: string,
    id: string,
    to: {
      readonly greenLb?: number;
      readonly roastedLb?: number;
      readonly because?: BatchBecause | null;
      readonly note?: string;
    },
    by: string,
    at: Date,
  ): Promise<void>;
  /** The batch with this number of this coffee in this roast. */
  batchIn(
    shopId: string,
    o: { readonly roastId: string; readonly coffeeId: string; readonly number: number },
  ): Promise<{ readonly id: string; readonly greenLb: number; readonly roastedLb: number } | null>;
  /** Green coffee that comes, without what it costs. Everybody on the shift may read it. */
  greenOnItsWay(shopId: string): Promise<readonly GreenOnItsWay[]>;
  /** "It is here." Null: somebody has said so already. */
  greenIsHere(
    shopId: string,
    o: {
      readonly purchaseId: string | null;
      readonly lotId: string | null;
      readonly name: string | null;
      readonly pounds: number;
      readonly on: PlainDate;
    },
    by: string,
    at: Date,
  ): Promise<{ readonly id: string; readonly name: string } | null>;

  saveRegular(
    shopId: string,
    r: Omit<RegularRow, "id" | "typedOn"> & { readonly id: string | null },
    at: Date,
  ): Promise<string>;
  forgetRegular(shopId: string, id: string): Promise<void>;
  saveExpense(
    shopId: string,
    e: Omit<ExpenseRow, "id"> & { readonly id: string | null },
    by: string,
    at: Date,
  ): Promise<string>;
  forgetExpense(shopId: string, id: string): Promise<void>;
  payees(shopId: string): Promise<ReadonlyMap<string, CostKind>>;
  /** What was sold on this day until these moments: on Eight Blocks, and at their own places. */
  soldUntil(
    shopId: string,
    day: PlainDate,
    until: { readonly here: Date; readonly own: Date },
  ): Promise<SoldUntil>;
  addReceipt(
    shopId: string,
    r: {
      readonly fileKey: string;
      readonly cameBy: ReceiptRow["cameBy"];
      readonly from: string | null;
      readonly words: ReceiptWords;
      readonly keepUntil: PlainDate;
    },
    at: Date,
  ): Promise<string>;
  /** Also one that is used already. */
  receipt(
    shopId: string,
    id: string,
  ): Promise<ReceiptRow & { readonly status: "waiting" | "used" | "not_a_cost" }>;
  useReceipt(shopId: string, id: string, as: "used" | "not_a_cost"): Promise<void>;

  saveBuyer(
    shopId: string,
    b: Omit<BuyerRow, "id" | "bought" | "hasPaper"> & {
      readonly id: string | null;
      readonly fileKey?: string;
    },
    at: Date,
  ): Promise<string>;
  forgetBuyer(shopId: string, id: string): Promise<void>;
  buyerPaper(shopId: string, id: string): Promise<string | null>;
  bought(shopId: string, buyerId: string, period: PlainDate, amount: Cents, by: string): Promise<void>;
  file(shopId: string, f: Omit<FilingRow, "filedOn"> & { readonly filedOn: PlainDate }): Promise<void>;
  aside(shopId: string, a: AsideRow, by: string, at: Date): Promise<void>;
  year(
    shopId: string,
    year: number,
    set: {
      readonly miles?: number | null;
      readonly homeOffice?: number | null;
    },
  ): Promise<void>;

  saveEvent(
    shopId: string,
    e: Omit<PlanEvent, "id"> & { readonly id: string | null },
    by: string,
    at: Date,
  ): Promise<string>;
  forgetEvent(shopId: string, id: string): Promise<void>;
  saveNote(
    shopId: string,
    n: Omit<NoteRow, "id"> & { readonly id: string | null },
    by: string,
    at: Date,
  ): Promise<string>;
  forgetNote(shopId: string, id: string): Promise<void>;
  setGoal(
    shopId: string,
    goal: { readonly amount: Cents; readonly by: PlainDate } | null,
    at: Date,
  ): Promise<void>;
  monthNote(
    shopId: string,
    month: string,
    note: { readonly wentWell: string | null; readonly toChange: string | null },
    at: Date,
  ): Promise<void>;
  /** Null takes the answer back. */
  answerStep(
    shopId: string,
    step: {
      readonly kind: StepKind;
      readonly about: string;
      readonly week: PlainDate;
      readonly due: PlainDate | null;
    },
    answer: { readonly as: "done" | "not_now"; readonly showAgainOn: PlainDate | null } | null,
    at: Date,
  ): Promise<void>;
  openedReview(shopId: string, week: PlainDate, at: Date): Promise<void>;

  keepFile(
    shopId: string,
    f: Pick<BusinessFile, "kind" | "place" | "source" | "name"> & { readonly sheet: Sheet },
    by: string,
    at: Date,
  ): Promise<string>;
  openFile(shopId: string, id: string): Promise<BusinessFile>;
  dropFile(shopId: string, id: string): Promise<void>;
  fileMemory(shopId: string, kind: BusinessFile["kind"], source: SalesSource): Promise<FileMemory>;
  rememberFile(
    shopId: string,
    kind: BusinessFile["kind"],
    source: SalesSource,
    memory: FileMemory,
    at: Date,
  ): Promise<void>;
  /** Which of these are here already: numbers of orders, or batches. */
  hereAlready(
    shopId: string,
    of: { readonly place: OwnPlace } | "batches",
    ids: readonly string[],
  ): Promise<ReadonlySet<string>>;
  /** Orders that are here stay as they are. Returns how many are new. */
  bringOrders(
    shopId: string,
    fileId: string,
    place: OwnPlace,
    orders: readonly BroughtOrder[],
    at: Date,
  ): Promise<number>;
  /** How many came by email since then, so that nobody can fill a shop's desk. */
  papersSince(shopId: string, since: Date): Promise<number>;
  /** Its lines go away. The days it speaks for have a number now, and what was typed about the same is gone. */
  finishFile(
    shopId: string,
    id: string,
    o: {
      readonly brought: number;
      readonly from: PlainDate | null;
      readonly until: PlainDate | null;
      readonly about: readonly SoldWhat[];
    },
    at: Date,
  ): Promise<void>;

  /** Shops that have begun, for the nightly job. */
  started(): Promise<readonly StartedShop[]>;
  /** The newest edition of a week, as it was shown. */
  snapshot(
    shopId: string,
    week: PlainDate,
  ): Promise<{ readonly edition: number; readonly preparedAt: Date; readonly numbers: unknown } | null>;
  saveSnapshot(
    shopId: string,
    r: {
      readonly week: PlainDate;
      readonly edition: number;
      readonly numbers: unknown;
      readonly missing: readonly string[];
    },
    at: Date,
  ): Promise<void>;
  /** A message about the numbers. It names the shop, ids and days: the database refuses anything else. */
  tell(kind: NumbersNews, shopId: string, about: Readonly<Record<string, string>>, at: Date): Promise<void>;
  /** Files that nobody looked at again. */
  tidyFiles(before: Date): Promise<number>;
  /** Receipts after seven years, letters after two, and the customers of a shop that left. */
  tidyPapers(today: PlainDate, at: Date): Promise<number>;

  /** The shop's own list, as it came in its files. */
  ownCustomers(shopId: string, timeZone: string): Promise<readonly OwnCustomerLine[]>;
  /** For the file with everything: each order, each payout, and what stands on the shelf of the page. */
  sellsHere(shopId: string, timeZone: string): Promise<SellsHere>;
  /** What stands behind a line of the list of regulars. Null: this person never allowed a message. */
  regular(shopId: string, person: string): Promise<RegularAddress | null>;
  /** The row that allows it. The database refuses somebody who said stop, and a second message within 90 days. */
  writeToRegular(
    shopId: string,
    to: RegularAddress & { readonly emailHash: string },
    m: { readonly body: string; readonly withUsual: boolean },
    by: string,
    at: Date,
  ): Promise<string>;

  /** One of us may look, until then. Null: nobody may. */
  letIn(shopId: string): Promise<{ readonly until: Date } | null>;
  allow(shopId: string, by: string, until: Date): Promise<void>;
  shutOut(shopId: string, at: Date): Promise<void>;
  /** "Shopify", "Square" and "bank": who asked to be told. */
  wants(shopId: string): Promise<readonly string[]>;
  /** The address for a calendar program. A new one ends the one before. */
  calendar(shopId: string, userId: string, tokenHash: string, at: Date): Promise<void>;
  /** To whom an address for a calendar belongs. Null: it was ended, or there never was one. */
  calendarOf(tokenHash: string): Promise<{ readonly shopId: string; readonly userId: string } | null>;
}
