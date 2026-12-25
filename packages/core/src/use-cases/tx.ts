import type { Entry } from "../books/entries";
import type { ChoiceKind, ChoiceOption } from "../orders/choices";
import type { OrderEventKind, OrderNow, OrderStatus } from "../orders/transitions";
import type { CardSeen } from "../ports/payment-gateway";
import type { Address } from "../ports/shipping-labels";
import type { CardRate } from "../pricing/card-fee";
import type { DiscountRule } from "../pricing/first-order";
import type { TaxRate } from "../pricing/tax-rate";
import type { Acquisition, PricingData } from "../pricing/types";
import type { Cents } from "../shared/money";
import type { PlainDate } from "../shared/plain-date";
import type { Who } from "../shared/who";
import type { Asks } from "./asks";
import type { Guests } from "./guest";
import type { MenuCoffee, MenuShop } from "./menu";
import type { PricedOrder, ShopWish } from "./price-bag";

// What a use case can read and write, inside one transaction (ports/unit-of-work.ts). Every method does one
// thing with the database and decides nothing. `packages/adapters` holds the SQL behind it.

export interface Tx {
  readonly who: Who;
  /** True the first time. The same key again, also from another server at the same moment, is false. */
  once(key: string): Promise<boolean>;
  readonly shopping: Shopping;
  readonly checkouts: Checkouts;
  readonly orders: Orders;
  readonly choices: Choices;
  readonly books: Books;
  readonly asks: Asks;
  readonly guests: Guests;
  readonly outbox: Outbox;
}

/** The customer, as far as we know them. Without an account it is only the email they typed. */
export interface Person {
  readonly userId: string | null;
  readonly email: string | null;
}

export interface SeenBefore {
  readonly broughtBy: Acquisition | null;
  readonly ordered: boolean;
  readonly hadDiscount: boolean;
}

export interface Shopping {
  menu(variantIds: readonly string[]): Promise<MenuCoffee[]>;
  /**
   * At each shop: who brought this person (null: nobody knows yet), have they ordered there, have they had the
   * discount. `without`: this checkout does not count.
   */
  history(
    roasteryIds: readonly string[],
    person: Person,
    seen: { readonly card?: string | null; readonly addressHash?: string | null; readonly without?: string },
  ): Promise<ReadonlyMap<string, SeenBefore>>;
  plans(roasteryIds: readonly string[]): Promise<ReadonlyMap<string, PricingData>>;
  discountRules(marketIds: readonly string[], at: Date): Promise<ReadonlyMap<string, DiscountRule>>;
  taxRates(regions: readonly string[]): Promise<TaxRate[]>;
  cardRate(marketId: string): Promise<CardRate>;
  mailHolidays(from: PlainDate): Promise<PlainDate[]>;
  /** We stopped this account (Web 10.20). */
  isStopped(person: Person): Promise<boolean>;
  /** Orders of a stopped roast, or everywhere, are off (Web 10.22). */
  isOff(what: string): Promise<boolean>;
  /** Locks these roasts, so that two people cannot both get the last place. */
  lockRoasts(roastIds: readonly string[]): Promise<void>;
}

export interface CheckoutRecord {
  readonly id: string;
  readonly status: "open" | "paid" | "failed" | "expired";
  readonly person: Person;
  readonly paymentId: string | null;
  readonly total: Cents;
  readonly currency: string;
  readonly declines: number;
  readonly createdAt: Date;
  readonly wish: CheckoutWish;
}

/** What the customer asked for. Kept with the checkout, so it can be priced again before paying. */
export interface CheckoutWish {
  readonly lines: readonly {
    readonly variantId: string;
    readonly grind: string;
    readonly quantity: number;
    readonly from: "shelf" | "roast";
    readonly saw: { readonly priceCents: number; readonly day: PlainDate | null } | null;
  }[];
  readonly shops: readonly ShopWish[];
  readonly name: string;
  readonly address: (Address & { readonly overruled: boolean }) | null;
  /** Shops whose own link or code brought them, in this browser. */
  readonly cameFrom: CameFrom;
  /** By shop: the exact price of the label, asked with the address in hand. */
  readonly postage: Readonly<Record<string, number>>;
}

/** By shop: whether the customer came through its printed code or its link. */
export type CameFrom = Readonly<Record<string, "roastery_qr" | "roastery_link">>;

export interface Checkouts {
  start(o: {
    readonly person: Person;
    readonly currency: string;
    readonly wish: CheckoutWish;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  /** Locks it until the transaction ends. */
  get(id: string): Promise<CheckoutRecord>;
  /** Throws away the drafts of this checkout and writes these. */
  writeDrafts(
    id: string,
    orders: readonly PricedOrder[],
    wish: CheckoutWish,
    addressHash: string | null,
  ): Promise<void>;
  /** The $3.00 is written down before the card is charged, so two open windows cannot both get it. */
  redeem(
    id: string,
    person: Person,
    seen: { readonly card: string | null; readonly addressHash: string | null },
  ): Promise<"done" | "somebody_was_faster">;
  giveBackDiscounts(id: string, at: Date): Promise<void>;
  setPayment(
    id: string,
    change: {
      readonly paymentId?: string;
      readonly card?: CardSeen;
      readonly declines?: number;
    },
  ): Promise<void>;
  setStatus(id: string, status: CheckoutRecord["status"], at: Date): Promise<void>;
  /** Started before this moment and still not paid. */
  unfinished(before: Date): Promise<{ readonly id: string; readonly paymentId: string | null }[]>;
  /** The first order at a shop decides for good who brought this customer. */
  rememberWhoBrought(checkoutId: string, at: Date): Promise<void>;
}

export interface OrderRecord extends OrderNow {
  readonly id: string;
  readonly number: string;
  readonly checkoutId: string;
  readonly shop: MenuShop;
  readonly person: Person;
  readonly pickupName: string | null;
  readonly shipTo: Address | null;
  readonly roastId: string | null;
  readonly roastOn: PlainDate | null;
  readonly pickupFrom: Date | null;
  readonly boxesLeaveAt: Date | null;
  readonly holdUntil: PlainDate | null;
  readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
  readonly coffee: Cents;
  /** Our discount and points in it. */
  readonly ours: Cents;
  readonly shipping: Cents;
  readonly tax: Cents;
  readonly total: Cents;
  readonly commission: Cents;
  readonly cardFee: Cents;
  readonly taxFiledBy: "roastery" | "hereabouts";
  readonly pointsUsed: number;
  readonly acquisition: "platform" | "roastery";
  readonly orderSeq: "first" | "repeat";
  readonly isTest: boolean;
  readonly placedAt: Date | null;
  readonly releasedAt: Date | null;
  readonly newBag: { readonly forOrderId: string; readonly on: "roastery" | "platform" } | null;
  readonly items: readonly OrderItem[];
}

export interface OrderItem {
  readonly id: string;
  readonly variantId: string;
  readonly productId: string;
  readonly name: string;
  readonly size: string;
  readonly grams: number;
  readonly grind: string;
  readonly quantity: number;
  readonly price: Cents;
  /** The day its bag was roasted, once we know it. */
  readonly roastedOn: PlainDate | null;
}

/** Who moved an order, for its history. */
export type By =
  | { readonly kind: "system" }
  | { readonly kind: "customer"; readonly userId: string }
  | { readonly kind: "roastery_member"; readonly userId: string };

export interface OrderChange {
  readonly roastId?: string | null;
  readonly roastOn?: PlainDate | null;
  readonly changeUntil?: Date | null;
  readonly readyAt?: Date | null;
  readonly holdUntil?: PlainDate | null;
  readonly fulfilledAt?: Date | null;
  readonly fulfillment?: "pickup" | "shipping";
  readonly pickupName?: string | null;
  readonly shipTo?: Address | null;
  readonly arrives?: { readonly from: PlainDate; readonly until: PlainDate } | null;
}

export interface Orders {
  /** Locks it until the transaction ends. Only an order that `who` may see: their own, or one of their shop. */
  get(ref: { readonly number: string } | { readonly id: string }): Promise<OrderRecord>;
  ofCheckout(checkoutId: string): Promise<OrderRecord[]>;
  /** Orders in this roast, in these states. */
  ofRoast(roastId: string, statuses: readonly OrderStatus[]): Promise<OrderRecord[]>;
  /**
   * Writes a step into the order and its history. `applyAction` has decided it. If somebody else was faster,
   * the order is not in `from` any more, and nothing happens: `ChangedMeanwhile`.
   */
  step(
    order: OrderRecord,
    step: {
      readonly to: OrderStatus;
      readonly event: OrderEventKind;
      readonly at: Date;
      readonly by: By;
      readonly proof?: "name" | "code" | "qr";
      readonly note?: string;
      readonly change?: OrderChange;
    },
  ): Promise<void>;
  /** Something happened that is no step, for example an email that came back. */
  note(orderId: string, event: OrderEventKind, at: Date, by: By, note?: string): Promise<void>;
  /** Takes bags off the shelf. False: somebody else was faster, and the bags are gone. */
  takeFromShelf(order: OrderRecord): Promise<boolean>;
  /** Puts the bags of a cancelled order back, if they are still fresh enough to sell. */
  putBackOnShelf(order: OrderRecord): Promise<void>;
  /** Too many bags in its roast after all, because two people paid in the same moment. */
  hasNoRoom(order: OrderRecord): Promise<boolean>;
  /** What the shop will get, waiting until the coffee is with the customer. */
  owe(order: OrderRecord, amount: Cents): Promise<void>;
  /** The money of an order is released once. */
  release(orderId: string, at: Date): Promise<boolean>;
  takeBackRelease(orderId: string): Promise<void>;
}

/** A question to the customer that waits for an answer (`order_choice`). One at a time for each order. */
export interface Choices {
  open(
    order: OrderRecord,
    choice: {
      readonly kind: ChoiceKind;
      readonly options: readonly ChoiceOption[];
      readonly withoutAnswer: ChoiceOption;
      readonly answerBy: Date;
      readonly shopSays?: string;
      /** What the options need, for example the next roast. */
      readonly offers?: Readonly<Record<string, string>>;
      readonly at: Date;
    },
  ): Promise<{ readonly id: string }>;
  /** Kinds this order was asked about before. */
  asked(orderId: string): Promise<ChoiceKind[]>;
}

export interface Books {
  write(
    entry: Entry,
    about: {
      readonly roasteryId?: string;
      readonly checkoutId?: string;
      readonly orderId?: string;
      readonly memo?: string;
      readonly at: Date;
    },
  ): Promise<void>;
}

/** A message is a row before it is an email, saved with the change it tells about. Only ids, never an amount. */
export interface Outbox {
  add(message: Message, at?: Date): Promise<void>;
}

/** What the worker does later. `docs/JOBS_AND_MESSAGES.md` says when each email goes out. */
export type Message =
  | { readonly kind: "email"; readonly email: string; readonly about: Readonly<Record<string, string>> }
  | { readonly kind: "refund"; readonly about: { readonly refundId: string } }
  | { readonly kind: "label"; readonly about: { readonly shipmentId: string } }
  | { readonly kind: "alarm"; readonly about: Readonly<Record<string, string>> };
