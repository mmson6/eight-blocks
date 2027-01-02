import type { Place } from "../../directory/near";
import type { OpenRoast } from "../../orders/bag";
import type { TaxFiler } from "../../pricing/order-tax";
import type { EveryWeeks } from "../../regular/rhythm";
import type { Cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import type { BillStatus } from "../../wholesale/bill";
import type { GetsThere, Ways } from "../../wholesale/on-its-way";
import type { BroughtBy, Pays, WholesaleRates } from "../../wholesale/terms";
import type { MenuCoffee, MenuShop } from "../menu";

// Businesses that buy 5 lb bags (docs/WHOLESALE.md, Web 13.4 to 13.14): what the use cases of this folder read and write.

export type CompanyKind = "office" | "cafe" | "shop" | "restaurant";

export interface CompanyAddress {
  readonly street: string;
  readonly unit: string | null;
  readonly city: string;
  readonly region: string;
  readonly postalCode: string;
}
export interface Company {
  readonly id: string;
  readonly slug: string;
  readonly marketId: string;
  readonly name: string;
  readonly kind: CompanyKind;
  readonly drinkers: number | null;
  readonly sellsItOn: boolean;
  readonly address: CompanyAddress;
  readonly at: Place | null;
  readonly deliverNote: string | null;
  readonly email: string;
  readonly phone: string | null;
  readonly grind: string;
  readonly certificate: { readonly key: string; readonly sentAt: Date } | null;
}
export type NewCompany = Omit<Company, "id" | "slug" | "certificate"> & { readonly at: Place | null };

export interface CompanyPerson {
  readonly userId: string;
  readonly email: string;
  readonly name: string | null;
}
export interface CompanyInvite {
  readonly id: string;
  readonly companyId: string;
  readonly email: string;
  /** A roaster typed this company in and asks it to join. Null: a colleague asks. */
  readonly fromShop: string | null;
  readonly invitedBy: string;
  readonly acceptedAt: Date | null;
}

/** How a roaster supplies businesses. */
export interface ShopOffer extends Ways {
  readonly shopId: string;
  /** Companies that find it here may ask. */
  readonly takesNew: boolean;
  readonly samples: boolean;
  readonly howToPay: string | null;
  /** What it said yes to. */
  readonly rates: { readonly firstBps: number; readonly laterBps: number; readonly firstMonths: number };
}

/** One row of a price list. */
export interface PriceRow {
  readonly id: string;
  readonly shopId: string;
  /** Null: a blend that is only made for businesses. */
  readonly productId: string | null;
  readonly name: string;
  /** Null: only one account gets it, at its own price. */
  readonly price: Cents | null;
  readonly onlyFor: string | null;
}

export type AccountStatus = "asked" | "open" | "declined" | "closed";
export interface WholesaleAccount {
  readonly id: string;
  readonly shopId: string;
  readonly companyId: string;
  readonly status: AccountStatus;
  readonly broughtBy: BroughtBy;
  readonly pays: Pays;
  readonly payDays: number | null;
  readonly rates: WholesaleRates;
  readonly certificateFrom: PlainDate | null;
  /** The file they looked at. */
  readonly certificateKey: string | null;
  /** The day of the certificate of which both sides heard that it runs out. */
  readonly toldEndOf: PlainDate | null;
  readonly note: string | null;
  readonly askedWords: string | null;
  readonly askedAt: Date;
  readonly openedAt: Date | null;
}

export interface WholesaleLine {
  /** The row of the price list. */
  readonly rowId: string;
  readonly productId: string | null;
  readonly name: string;
  readonly bags: number;
  readonly grams: number;
  readonly price: Cents;
  /** "All roasted" said this day. Until then it is the day of its roast. `in`: that roast. Its order can have gone on into another one. */
  readonly roasted?: { readonly on: PlainDate; readonly at: Date; readonly in: string | null } | null;
  /** It came off the invoice, because this roast was stopped. */
  readonly stopId?: string | null;
  /** The roast of these bags is stopped now. */
  readonly isStopped?: boolean;
}
/** Its roast was stopped before it left, so it is not in the order anymore. */
export interface TakenOut {
  readonly stopId: string;
  readonly kind: "quality" | "safety";
  readonly roastedOn: PlainDate;
  readonly line: WholesaleLine;
}
export type WholesaleKind = "order" | "regular" | "event" | "sample";
export type WholesaleStatus = "asked" | "placed" | "out" | "cancelled" | "declined";
export interface WholesaleOrder {
  readonly id: string;
  readonly number: string;
  readonly accountId: string;
  readonly shopId: string;
  readonly companyId: string;
  readonly kind: WholesaleKind;
  readonly status: WholesaleStatus;
  readonly regularId: string | null;
  readonly plannedOn: PlainDate | null;
  readonly roastId: string | null;
  readonly roastOn: PlainDate | null;
  readonly openUntil: Date | null;
  readonly getsThere: GetsThere;
  readonly goesOutOn: PlainDate | null;
  readonly grind: string;
  readonly shipTo: CompanyAddress & { readonly recipient: string };
  readonly event: { readonly on: PlainDate; readonly people: number | null } | null;
  readonly words: string | null;
  readonly lines: readonly WholesaleLine[];
  readonly takenOut: readonly TakenOut[];
  readonly coffee: Cents;
  readonly taxBps: number;
  readonly tax: Cents;
  readonly taxFiledBy: TaxFiler;
  readonly feeBps: number;
  readonly fee: Cents;
  readonly placedBy: string | null;
  readonly placedAt: Date | null;
  readonly toldAt: Date | null;
  /** The day it should have gone out is over, and we asked the shop whether it did. It holds up no other turn from then on. */
  readonly askedOutAt: Date | null;
  readonly outAt: Date | null;
  readonly tracking: string | null;
  readonly ended: { readonly at: Date; readonly by: EndedBy; readonly because: string | null } | null;
  readonly billId: string | null;
  readonly createdAt: Date;
}
export type EndedBy = "company" | "roastery" | "clock";
export type NewWholesaleOrder = Omit<
  WholesaleOrder,
  "id" | "number" | "fee" | "toldAt" | "askedOutAt" | "outAt" | "tracking" | "ended" | "billId" | "takenOut"
>;
export type WholesaleOrderChange = Partial<
  Pick<
    WholesaleOrder,
    | "status"
    | "roastId"
    | "roastOn"
    | "openUntil"
    | "goesOutOn"
    | "getsThere"
    | "shipTo"
    | "coffee"
    | "taxBps"
    | "tax"
    | "feeBps"
    | "fee"
    | "placedAt"
    | "toldAt"
    | "askedOutAt"
    | "outAt"
    | "tracking"
    | "ended"
    | "billId"
    | "lines"
    | "takenOut"
  >
>;

export interface WholesaleRegular {
  readonly id: string;
  readonly accountId: string;
  readonly shopId: string;
  readonly companyId: string;
  readonly everyWeeks: EveryWeeks;
  readonly anchor: PlainDate;
  readonly status: "active" | "paused" | "stopped";
  readonly pausedUntil: PlainDate | null;
  readonly lines: readonly { readonly rowId: string; readonly bags: number }[];
}
export type WholesaleRegularChange = Partial<
  Pick<WholesaleRegular, "everyWeeks" | "anchor" | "status" | "pausedUntil" | "lines">
> & { readonly stoppedAt?: Date };

export interface WholesaleBill {
  readonly id: string;
  readonly number: string;
  readonly companyId: string;
  /** Null: ours, for all roasters together. */
  readonly shopId: string | null;
  /** "2027-04": the month it collects. Null: one delivery. */
  readonly month: string | null;
  readonly status: BillStatus;
  readonly issuedOn: PlainDate | null;
  readonly dueOn: PlainDate;
  readonly paymentId: string | null;
  /** How often it was owed anew: a payment was given up, or a bank took the money back. Each time has one payment. */
  readonly paymentTry: number;
  /** Somebody pays it right now. It stands still until that has an end. */
  readonly payingSince: Date | null;
  readonly onItsWayAt: Date | null;
  readonly paidAt: Date | null;
  readonly paidWith: "card" | "bank" | "outside" | null;
  readonly remindedAt: Date | null;
  readonly reminders: number;
  readonly createdAt: Date;
}
export type WholesaleBillChange = Partial<
  Omit<WholesaleBill, "id" | "number" | "companyId" | "shopId" | "month" | "createdAt">
>;
/** Something was wrong with a delivery. */
export interface WholesaleCredit {
  readonly id: string;
  readonly orderId: string;
  readonly number: string;
  readonly shopId: string;
  readonly companyId: string;
  readonly coffee: Cents;
  readonly tax: Cents;
  readonly fee: Cents;
  /** As its order says. */
  readonly taxFiledBy: TaxFiler;
  readonly because: string;
  readonly billId: string | null;
  readonly givenAt: Date;
}
/** What one roaster got of a bill that was paid here. */
export interface BillPart {
  readonly shopId: string;
  readonly coffee: Cents;
  readonly tax: Cents;
  /** The part of the tax that we send to the state. */
  readonly ourTax: Cents;
  readonly fee: Cents;
  readonly cardFee: Cents;
}

/** A coffee that a business can order from a roaster now, with its roasts. */
export interface OnTheList {
  readonly rowId: string;
  readonly productId: string | null;
  readonly name: string;
  readonly shop: MenuShop;
  /** Only this account gets it. */
  readonly isTheirs: boolean;
  /** For five pounds, for this company. */
  readonly price: Cents;
  readonly decaf: boolean;
  /** Medium roast and not flavored: nobody asks for something else. */
  readonly forEverybody: boolean;
  readonly roasts: readonly OpenRoast[];
}

export interface WholesaleSettings {
  readonly firstBps: number;
  readonly laterBps: number;
  readonly firstMonths: number;
  readonly card: { readonly rateBps: number; readonly fixed: Cents };
  readonly bank: { readonly rateBps: number; readonly most: Cents };
  readonly timeZone: string;
  readonly currency: string;
}

export interface WholesaleBook {
  /** What a city asks of new accounts, and what a bank transfer costs. */
  settings(marketId: string): Promise<WholesaleSettings>;
  marketOf(slug: string): Promise<{
    readonly id: string;
    readonly shipsTo: readonly string[];
    /** The state of its middle. */
    readonly region: string | null;
  } | null>;
  /** What the paper is called with which this state believes that somebody sells the coffee on. Null: nobody has looked it up. */
  resaleForm(region: string, on: PlainDate): Promise<string | null>;
  /** The id of a roaster by its name in our addresses. */
  shopOf(slug: string): Promise<string | null>;
  /** The middle of a ZIP code. */
  placeOf(postalCode: string): Promise<Place | null>;
  /** Everything these roasters have, also what is not in the shop. */
  menu(shopIds: readonly string[]): Promise<MenuCoffee[]>;

  /**
   * Holds it: whoever changes something of a company comes after whoever does so now. With `member`: null also when it is somebody
   * else's.
   */
  company(ref: { readonly id: string } | { readonly slug: string }, member?: string): Promise<Company | null>;
  companiesOf(userId: string): Promise<Company[]>;
  /**
   * Holds several of them at once: those of these orders, of a roaster, or of a person. Always in the same order, so two shops that
   * supply the same offices never wait for each other in a circle. One alone is held by reading something of it.
   */
  holdAll(
    of: { readonly orders: readonly string[] } | { readonly shopId: string } | { readonly userId: string },
  ): Promise<void>;
  addCompany(c: NewCompany, at: Date): Promise<Company>;
  saveCompany(id: string, change: Partial<Omit<Company, "id" | "slug" | "marketId">>): Promise<void>;
  /** Two rows were one business. Everything of the first one belongs to the second one, and the first one is gone. */
  join(from: string, to: string): Promise<void>;
  people(companyId: string): Promise<CompanyPerson[]>;
  addPerson(companyId: string, userId: string, at: Date): Promise<void>;
  removePerson(companyId: string, userId: string): Promise<void>;
  /** The same address asked twice keeps the same invitation. */
  invite(o: Omit<CompanyInvite, "id" | "acceptedAt"> & { readonly at: Date }): Promise<string>;
  invitation(id: string): Promise<CompanyInvite | null>;
  invitations(companyId: string): Promise<CompanyInvite[]>;
  acceptInvite(id: string, at: Date): Promise<void>;
  dropInvite(id: string): Promise<void>;

  offer(shopId: string): Promise<ShopOffer | null>;
  /** Roasters of a city that supply businesses and take orders. */
  offers(marketId: string): Promise<ShopOffer[]>;
  saveOffer(offer: ShopOffer, by: string, at: Date, agreed: boolean): Promise<void>;
  rows(shopIds: readonly string[]): Promise<PriceRow[]>;
  /** By the id of a row, also of one that is off the list. */
  names(rowIds: readonly string[]): Promise<Record<string, string>>;
  addRow(row: Omit<PriceRow, "id">, at: Date): Promise<string>;
  saveRow(id: string, change: { readonly name?: string; readonly price?: Cents }): Promise<void>;
  removeRow(id: string, at: Date): Promise<void>;
  ownPrices(
    accountIds: readonly string[],
  ): Promise<{ readonly accountId: string; readonly rowId: string; readonly price: Cents }[]>;
  /** Null: the list price again. */
  setOwnPrice(o: {
    readonly shopId: string;
    readonly accountId: string;
    readonly rowId: string;
    readonly price: Cents | null;
  }): Promise<void>;

  /** Holds its company. */
  account(
    ref: { readonly id: string } | { readonly shopId: string; readonly companyId: string },
  ): Promise<WholesaleAccount | null>;
  accounts(of: { readonly shopId: string } | { readonly companyId: string }): Promise<WholesaleAccount[]>;
  addAccount(a: Omit<WholesaleAccount, "id">): Promise<string>;
  saveAccount(
    id: string,
    change: Partial<Omit<WholesaleAccount, "id" | "shopId" | "companyId">> & {
      readonly endedAt?: Date | null;
    },
  ): Promise<void>;

  /** Holds its company. */
  order(ref: { readonly id: string } | { readonly number: string }): Promise<WholesaleOrder | null>;
  orders(o: {
    readonly shopId?: string;
    readonly companyId?: string;
    readonly accountId?: string;
    readonly billIds?: readonly string[];
    readonly roastId?: string;
    readonly statuses?: readonly WholesaleStatus[];
    /** The last ones first, so many at most. */
    readonly last?: number;
  }): Promise<WholesaleOrder[]>;
  /** Who has this coffee of this day, or gets it still. For a batch that is stopped. */
  withCoffee(o: {
    readonly shopId: string;
    readonly productId: string;
    readonly roastedOn: PlainDate;
  }): Promise<WholesaleOrder[]>;
  /**
   * "All roasted", or only some coffees, for the bags of cafés: this day stands on them. Holds the companies. `left`: so many lines of this roast
   * wait for another word.
   */
  sayRoasted(o: {
    readonly roastId: string;
    /** Coffees, or rows of the price list for a blend. Null: everything that is left. */
    readonly of: readonly string[] | null;
    readonly on: PlainDate;
    readonly at: Date;
  }): Promise<{ readonly coffees: readonly string[]; readonly left: number }>;
  /** Said between these two, and taken back. What was stopped meanwhile keeps its day. Returns how many lines. */
  takeRoastedBack(o: {
    readonly roastId: string;
    readonly since: Date;
    readonly until: Date;
  }): Promise<number>;
  addOrder(o: NewWholesaleOrder): Promise<{ readonly id: string; readonly number: string }>;
  saveOrder(id: string, change: WholesaleOrderChange): Promise<void>;

  /** Holds its company. */
  regular(id: string): Promise<WholesaleRegular | null>;
  regulars(of: { readonly shopId: string } | { readonly companyId: string }): Promise<WholesaleRegular[]>;
  addRegular(r: Omit<WholesaleRegular, "id" | "status" | "pausedUntil">, at: Date): Promise<string>;
  saveRegular(id: string, change: WholesaleRegularChange): Promise<void>;
  /** The turn that waits for its day, and the last one before it. */
  turns(regularId: string): Promise<{
    readonly open: WholesaleOrder | null;
    readonly last: { readonly plannedOn: PlainDate; readonly roastOn: PlainDate | null } | null;
    /** Days of the rhythm that had their turn already, also those that somebody skipped. */
    readonly known: readonly PlainDate[];
  }>;
  /** A turn that nobody has been told about yet is planned again from the start. */
  dropTurn(orderId: string): Promise<void>;

  /** Holds its company. */
  bill(
    ref: { readonly id: string } | { readonly number: string } | { readonly paymentId: string },
  ): Promise<WholesaleBill | null>;
  /** The bill that collects this month, or a new one. */
  collecting(o: {
    readonly companyId: string;
    readonly shopId: string | null;
    readonly month: string;
    readonly dueOn: PlainDate;
    readonly at: Date;
  }): Promise<string>;
  addBill(o: {
    readonly companyId: string;
    readonly shopId: string;
    readonly issuedOn: PlainDate;
    readonly dueOn: PlainDate;
    readonly at: Date;
  }): Promise<string>;
  saveBill(id: string, change: WholesaleBillChange): Promise<void>;
  /** Nothing was ever on it. */
  dropBill(id: string): Promise<void>;
  /** Somebody began to pay before this moment, and we never heard how it ended. */
  halfPaid(before: Date): Promise<{ readonly id: string; readonly paymentId: string | null }[]>;
  bills(o: {
    readonly companyId?: string;
    /** Bills of this roaster, and ours with something of it on them. */
    readonly shopId?: string;
    readonly statuses?: readonly BillStatus[];
    readonly last?: number;
  }): Promise<WholesaleBill[]>;
  parts(billIds: readonly string[]): Promise<(BillPart & { readonly billId: string })[]>;
  saveParts(billId: string, parts: readonly BillPart[]): Promise<void>;

  credits(o: {
    readonly billIds?: readonly string[];
    readonly orderId?: string;
    /** Not on a bill yet. */
    readonly waitsFor?: { readonly companyId: string; readonly shopIds: readonly string[] };
  }): Promise<WholesaleCredit[]>;
  addCredit(
    c: Omit<WholesaleCredit, "id" | "number" | "taxFiledBy"> & { readonly givenBy: string },
  ): Promise<void>;
  /** So much of it comes off this bill. The rest of it waits on. */
  useCredit(id: string, billId: string, part: Pick<WholesaleCredit, "coffee" | "tax" | "fee">): Promise<void>;
  /** They wait for the next bill again. */
  freeCredits(ids: readonly string[]): Promise<void>;

  /** What the clock has to do now. */
  due(now: Date): Promise<{
    /** Active, and nothing waits for its day. Or a pause that is over. */
    readonly regulars: readonly string[];
    /** Placed or asked, and its roast was moved, called off, or is gone. */
    readonly roastChanged: readonly string[];
    /** Asked, and orders for its roast have closed. */
    readonly unanswered: readonly string[];
    /** Regular ones that close within a day or so, and nobody has told the company. */
    readonly toTell: readonly string[];
    /** They should have gone out by yesterday, nobody pressed it, and it is ten o'clock at their shop. The oldest first. */
    readonly forgotten: readonly { readonly shopId: string; readonly orderIds: readonly string[] }[];
    /** Their certificate ends within a month, and nobody has heard about it. */
    readonly certificates: readonly { readonly companyId: string; readonly accountIds: readonly string[] }[];
  }>;
}
