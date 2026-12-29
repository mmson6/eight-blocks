import type { Cents } from "../shared/money";
import type { PlainDate } from "../shared/plain-date";
import type { DatedCost, Payment } from "./costs";
import type { GreenArrived } from "./green";
import type { LOSS_OF_LEVEL_BPS } from "./roast-loss";

// What we know about the business of a shop: what it typed, what it sent as a file, what was sold on Eight Blocks.
// `openBook` counts everything else from it.

export const PLACES = ["eightblocks", "website", "counter", "wholesale"] as const;
export type SalesPlace = (typeof PLACES)[number];
/** Their own places. Only the shop can tell us about them. */
export type OwnPlace = Exclude<SalesPlace, "eightblocks">;
export const OWN_PLACES = ["website", "counter", "wholesale"] as const satisfies readonly OwnPlace[];

/** One coffee in one size at one place. */
export interface SoldRow {
  /** The day, or for older rows the first day of the part of a week that lies in one month. */
  readonly on: PlainDate;
  readonly place: SalesPlace;
  /** Null: coffee, but none of theirs that we know. */
  readonly coffeeId: string | null;
  readonly grams: number | null;
  /** A refund takes money off and no bag: its beans are gone anyway. */
  readonly bags: number;
  readonly cents: Cents;
  /** For one that went wrong. Its beans count, but nobody wanted one bag more. */
  readonly isNewBag?: boolean;
  /** A café that orders here (docs/WHOLESALE.md): we know it, and nobody has to tell us. */
  readonly fromHere?: true;
}
/** The orders of one of their own places, from a file. */
export interface OrdersRow {
  readonly on: PlainDate;
  readonly place: OwnPlace;
  readonly orders: number;
  readonly mailed: number;
  /** The shop paid the postage itself. */
  readonly freePostage: number;
}
/** What came off on Eight Blocks, to the cent, less what a refund gave back. */
export interface HereRow {
  readonly on: PlainDate;
  readonly orders: number;
  readonly fees: Cents;
  readonly postage: Cents;
  /** The price of coffee that went back to customers. */
  readonly refunded: Cents;
}
export type SoldWhat = "coffee" | "drinks_and_food" | "goods";
/** One number for one place and a few days. */
export interface TypedTotal {
  readonly place: OwnPlace;
  readonly what: SoldWhat;
  readonly from: PlainDate;
  readonly until: PlainDate;
  readonly cents: Cents;
  readonly bags: number | null;
}
/** Drinks, food and mugs from a file. */
export interface OtherRow {
  readonly on: PlainDate;
  readonly place: OwnPlace;
  readonly what: Exclude<SoldWhat, "coffee">;
  readonly cents: Cents;
}
/** Days of which a file told us. */
export interface CoveredDays {
  readonly place: OwnPlace;
  readonly from: PlainDate;
  readonly until: PlainDate;
}
export interface NotSoldRow {
  readonly on: PlainDate;
  /** Null: a bit of everything. */
  readonly coffeeId: string | null;
  /** Roasted. */
  readonly pounds: number;
}

export interface SizeFacts {
  readonly id: string;
  readonly label: string;
  readonly grams: number;
  readonly price: Cents;
  /** Bag, valve and label. Null: nobody typed it. */
  readonly packaging: Cents | null;
  readonly onSale: boolean;
}
export interface CoffeeFacts {
  readonly id: string;
  readonly name: string;
  readonly roast: keyof typeof LOSS_OF_LEVEL_BPS | null;
  /** It stands on their page. */
  readonly onSale: boolean;
  /** As it is known today. For a week that is over ask the book (`lossAt`). */
  readonly lossBps: number;
  readonly lossFrom: "usual" | "typed" | "weighed";
  readonly madeOf: readonly { readonly lotId: string; readonly shareBps: number }[];
  readonly sizes: readonly SizeFacts[];
  /** The coffees of a set. Empty for a coffee. */
  readonly parts: readonly { readonly coffeeId: string; readonly grams: number }[];
}
export interface LotFacts {
  readonly id: string;
  readonly name: string;
  readonly arrived: readonly GreenArrived[];
  readonly counts: readonly { readonly on: PlainDate; readonly pounds: number }[];
}
export interface BatchFacts {
  readonly on: PlainDate;
  readonly coffeeId: string;
  readonly greenLb: number;
  readonly roastedLb: number;
  /** Its green coffee is gone, and what came out says nothing about what this coffee usually loses. */
  readonly gotAway?: boolean;
}
/** What a sale costs at one of their own places (Web 18.6). */
export interface PlaceRate {
  readonly rateBps: number;
  readonly fixed: Cents;
  /** For each order that is mailed. */
  readonly box: Cents;
  /** For each order they mail for free. */
  readonly freePostage: Cents;
}

export interface Facts {
  readonly today: PlainDate;
  /** From here on every row stands for one day. */
  readonly dailyFrom: PlainDate;
  readonly sold: readonly SoldRow[];
  readonly orders: readonly OrdersRow[];
  readonly here: readonly HereRow[];
  /** What we take of orders of cafés and offices, and what a card or a transfer costs. */
  readonly businessFees?: readonly { readonly on: PlainDate; readonly cents: Cents }[];
  readonly typed: readonly TypedTotal[];
  readonly other: readonly OtherRow[];
  readonly covered: readonly CoveredDays[];
  readonly notSold: readonly NotSoldRow[];
  readonly coffees: readonly CoffeeFacts[];
  readonly lots: readonly LotFacts[];
  readonly batches: readonly BatchFacts[];
  readonly rates: Readonly<Record<"counter" | "website", PlaceRate>>;
  /** What a café pays, and what it gets it in. Asked once, because a typed number says nothing about pounds. */
  readonly wholesale: {
    readonly centsPerLb: Cents | null;
    readonly bagLb: number;
    readonly packaging: Cents | null;
  };
  readonly drinks: { readonly sells: boolean; readonly costBps: number };
  readonly regular: readonly DatedCost[];
  readonly payments: readonly Payment[];
}
