import type { Account, Entry, EntryKind } from "../books/entries";
import type { OpenRoast } from "../orders/bag";
import type { BoxMeans } from "../orders/box-news";
import type { ChoiceKind, ChoiceOption } from "../orders/choices";
import type { OrderNow } from "../orders/order-now";
import type { OrderEventKind, OrderState, OrderStatus } from "../orders/transitions";
import type { CardSeen } from "../ports/payment-gateway";
import type { Address, BoxMeasured, BoxNews, LabelBought } from "../ports/shipping-labels";
import type { CardRate } from "../pricing/card-fee";
import type { DiscountRule } from "../pricing/first-order";
import type { BoxSize, OwnBox } from "../pricing/parcel";
import type { GivenBefore, RefundParts } from "../pricing/refund";
import type { TaxRate } from "../pricing/tax-rate";
import type { Acquisition, PricingData } from "../pricing/types";
import type { CarrierClaim } from "../problems/carrier-claim";
import type { Payer, ProblemKind } from "../problems/handling";
import type { ReportNow, ReportStatus } from "../problems/report-now";
import type { TalkNow } from "../problems/talk-now";
import type { EveryWeeks } from "../regular/rhythm";
import type { Cents } from "../shared/money";
import type { PlainDate } from "../shared/plain-date";
import type { Who } from "../shared/who";
import type { Accounts } from "./account/accounts";
import type { Phones } from "./account/phones";
import type { Asks } from "./asks";
import type { PostagePrices } from "./care/postage";
import type { Tidying } from "./care/tidy";
import type { Reminders } from "./care/us";
import type { Guests } from "./guest";
import type { Claims } from "./joining/claims";
import type { Notices } from "./joining/leaving";
import type { Setups } from "./joining/setup";
import type { MenuCoffee, MenuShop, MenuSize } from "./menu";
import type { Closing } from "./money/close-days";
import type { Disputes } from "./money/disputes";
import type { Payouts } from "./money/payouts";
import type { ConnectionBook } from "./numbers/connection-book";
import type { Numbers } from "./numbers/desk";
import type { Arrivals } from "./orders/arrivals";
import type { BoxRecord } from "./orders/boxes";
import type { OpenChoice } from "./orders/choose";
import type { Friends } from "./orders/friend";
import type { GiftOfOrder, Gifts, GiftWish } from "./orders/gifts";
import type { LockScreens } from "./orders/lock-screen";
import type { RefundReason } from "./orders/money-back";
import type { NotAgainBecause } from "./orders/more";
import type { PostageBecause, RoastRecord } from "./orders/moving";
import type { WalletBook } from "./orders/wallet";
import type { OurBoxes } from "./ours/boxes";
import type { OurCities } from "./ours/cities";
import type { OurDiscounts } from "./ours/discount";
import type { OurDisputes } from "./ours/disputes";
import type { OurFees } from "./ours/fees";
import type { OurLetters } from "./ours/letters";
import type { OurListings } from "./ours/listings";
import type { OurLog } from "./ours/log";
import type { OurMistakes } from "./ours/mistakes";
import type { OurCustomers } from "./ours/people";
import type { OurPoints } from "./ours/points";
import type { PreparedShops } from "./ours/prepared";
import type { OurProblems } from "./ours/problems";
import type { OurShops } from "./ours/shops";
import type { OurStaff } from "./ours/staff";
import type { OurTerms } from "./ours/terms";
import type { PointsBook } from "./points/book";
import type { Invites } from "./points/invites";
import type { PricedOrder, ShopWish } from "./price-bag";
import type { NewReport, ReportRecord } from "./problems/report";
import type { ShopAnswer } from "./problems/shop-side";
import type { NewStop, StopChoice, StopRecord } from "./problems/stops";
import type { Standings } from "./quality/standings";
import type { Regulars } from "./regular/book";
import type { SampleShops } from "./sample/shop";
import type { HomeShelf } from "./shelf";
import type { Catalog } from "./shop/coffees";
import type { Days } from "./shop/days";
import type { ShopDevices } from "./shop/devices";
import type { Goods } from "./shop/goods";
import type { Imports, OwnStores } from "./shop/imports";
import type { ShopWords } from "./shop/news";
import type { OtherDays } from "./shop/other-days";
import type { Places } from "./shop/place";
import type { Team } from "./shop/team";
import type { TeamPhones } from "./shop/team-phones";
import type { WebLinks } from "./shop/web-links";
import type { Talks } from "./talk";
import type { Telling } from "./telling/morning";
import type { ShopNews } from "./telling/shops";
import type { WholesaleBook } from "./wholesale/book";
import type { OwnProblem } from "./work/day";
import type { Hands } from "./work/hands";
import type { Watching } from "./work/watch";

// What a use case can read and write, inside one transaction (ports/unit-of-work.ts). Every method does one
// thing with the database and decides nothing. `packages/adapters` holds the SQL behind it.

export interface Tx {
  readonly who: Who;
  /** True the first time. The same key again, also from another server at the same moment, is false. */
  once(key: string): Promise<boolean>;
  /** How often it was since then, with this time. For limits against misuse (JOBS_AND_MESSAGES.md, part 6). */
  count(key: string, since: Date): Promise<number>;
  readonly shopping: Shopping;
  readonly checkouts: Checkouts;
  readonly orders: Orders;
  readonly choices: Choices;
  /** Who stands at a counter right now (`use-cases/orders/arrivals.ts`). */
  readonly arrivals: Arrivals;
  /** Who picks up a bag for somebody else (`use-cases/orders/friend.ts`). */
  readonly friends: Friends;
  /** Whose lock screen an order stands on (`use-cases/orders/lock-screen.ts`). */
  readonly lockScreens: LockScreens;
  /** Cards of orders in the wallets of phones (`use-cases/orders/wallet.ts`). */
  readonly wallets: WalletBook;
  /** Lists that several people of a shop share (`use-cases/work/hands.ts`). */
  readonly hands: Hands;
  readonly shops: Shops;
  readonly tests: TestOrders;
  /** The one made-up shop for the people who try our apps (`use-cases/sample/shop.ts`). */
  readonly sampleShops: SampleShops;
  readonly points: PointsBook;
  readonly invites: Invites;
  readonly gifts: Gifts;
  /** The same coffee every two weeks (`use-cases/regular`). */
  readonly regulars: Regulars;
  readonly refunds: Refunds;
  readonly postage: PostagePayments;
  readonly roasts: Roasts;
  readonly boxes: Boxes;
  readonly problems: Problems;
  readonly stops: Stops;
  readonly talks: Talks;
  readonly uploads: Uploads;
  readonly books: Books;
  readonly asks: Asks;
  /** Who hears what in the morning (`use-cases/telling`). */
  readonly telling: Telling;
  /** What shops hear by itself besides their orders. */
  readonly shopNews: ShopNews;
  /** A few words of a shop to its followers (Web 13.2). */
  readonly shopWords: ShopWords;
  readonly guests: Guests;
  /** A person with an account: name, addresses, emails, and leaving (`use-cases/account`). */
  readonly accounts: Accounts;
  /** The phones that show our notices, and which ones. */
  readonly phones: Phones;
  /** The coffee somebody has at home (`use-cases/shelf`). */
  readonly homeShelf: HomeShelf;
  /** What an owner changes about their shop (`use-cases/shop`). Written as the person themselves. */
  readonly catalog: Catalog;
  readonly days: Days;
  /** One day that is not like the others (`use-cases/shop/other-days.ts`). */
  readonly otherDays: OtherDays;
  readonly places: Places;
  readonly goods: Goods;
  readonly imports: Imports;
  readonly stores: OwnStores;
  readonly team: Team;
  /** Phones of the team (`use-cases/shop/team-phones.ts`), and tablets that belong to the shop (`use-cases/shop/devices.ts`). */
  readonly teamPhones: TeamPhones;
  readonly shopDevices: ShopDevices;
  /** What a shop would only notice too late (`use-cases/work/watch.ts`). */
  readonly watching: Watching;
  /** Pages of the website that an app has opened (`use-cases/shop/web-links.ts`). */
  readonly webLinks: WebLinks;
  readonly payouts: Payouts;
  /** Our books against the list of the payment company, and what goes to a customer's bank. */
  readonly closing: Closing;
  readonly disputes: Disputes;
  readonly switches: Switches;
  /** What keeps the place in order by itself (`use-cases/care`). */
  readonly postagePrices: PostagePrices;
  readonly reminders: Reminders;
  readonly tidying: Tidying;
  /** How well each shop keeps its promises, and where it stands (`use-cases/quality`). */
  readonly standings: Standings;
  /** From a page to a shop, and away again (`use-cases/joining`). */
  readonly claims: Claims;
  readonly setups: Setups;
  readonly notices: Notices;
  /** The owner's numbers (`use-cases/numbers`). Our own code cannot read them. */
  readonly numbers: Numbers;
  /** Its connected store, register and bank, and what they left here. */
  readonly connections: ConnectionBook;
  /** What we do ourselves (`use-cases/ours`). */
  readonly ourLog: OurLog;
  readonly ourStaff: OurStaff;
  readonly ourCustomers: OurCustomers;
  readonly ourLetters: OurLetters;
  readonly ourListings: OurListings;
  readonly ourShops: OurShops;
  readonly ourFees: OurFees;
  readonly ourDiscounts: OurDiscounts;
  readonly ourPoints: OurPoints;
  readonly ourCities: OurCities;
  readonly ourTerms: OurTerms;
  readonly prepared: PreparedShops;
  readonly ourProblems: OurProblems;
  readonly ourDisputes: OurDisputes;
  readonly ourBoxes: OurBoxes;
  /** What our own programs could not do (Web 10.30). */
  readonly mistakes: OurMistakes;
  /** Businesses that buy 5 lb bags (`use-cases/wholesale`). */
  readonly wholesale: WholesaleBook;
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
  /** `withoutRegular`: the place that this regular order keeps in a roast counts as free. */
  menu(variantIds: readonly string[], o?: { readonly withoutRegular?: string }): Promise<MenuCoffee[]>;
  shops(roasteryIds: readonly string[]): Promise<MenuShop[]>;
  /** Everything one shop has, also what is not for sale. */
  menuOf(roasteryId: string): Promise<MenuCoffee[]>;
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
  /** Somebody has pressed "Pay", and we do not know the end yet. What is in it stands still until then. */
  readonly paying: Paying | null;
  readonly total: Cents;
  readonly currency: string;
  readonly declines: number;
  readonly createdAt: Date;
  /** Kept until it is paid. */
  readonly wish: CheckoutWish;
}
export interface Paying {
  readonly since: Date;
  /** Their bank asks them something, and has not told us what they said. */
  readonly bankAsks: boolean;
}

/** What the customer asked for. Kept with the checkout, so it can be priced again before paying. */
export interface CheckoutWish {
  readonly lines: readonly {
    readonly variantId: string;
    readonly grind: string;
    readonly quantity: number;
    readonly from: "shelf" | "roast";
    readonly saw: { readonly priceCents: number; readonly day: PlainDate | null } | null;
    /** A gift may wait for a later roast (Web 12.9). */
    readonly notBefore?: PlainDate;
  }[];
  readonly shops: readonly ShopWish[];
  readonly name: string;
  /** `keep`: "Keep this address for next time." Only somebody with an account can want that. */
  readonly address: (Address & { readonly overruled: boolean; readonly keep?: boolean }) | null;
  /** Shops whose own link or code brought them, in this browser. */
  readonly cameFrom: CameFrom;
  /** By shop: the exact price of the label, asked with the address in hand. */
  readonly postage: Readonly<Record<string, number>>;
  /** "Use 184P" (Web 12.2). As many as there are, and as the coffee costs. */
  readonly usePoints?: boolean;
  /** "Send it regularly" (Web 12.6). When this is paid it begins. `terms`: the words and numbers they said yes to. */
  readonly regular?: { readonly everyWeeks: EveryWeeks; readonly terms: RegularTerms };
  /** The word of a friend's link that was opened in this browser (Web 12.10). */
  readonly invitedBy?: string;
  /** Coffee for somebody else (Web 12.9). */
  readonly gift?: GiftWish;
}

/** What stands beside the button that begins a regular order (docs/FLOWS.md, part 8). */
export interface RegularOffer {
  readonly everyWeeks: EveryWeeks;
  readonly get: "pickup" | "shipping";
  readonly quantity: number;
  /** One bag, and the box if there is one. Before tax. */
  readonly unitCents: number;
  readonly shippingCents: number;
}
export type RegularTerms = RegularOffer & { readonly text: string };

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
  /** The $3.00 was missing and is paid now. False: this person, card or address has had it before. */
  redeemLate(order: OrderRecord, ruleId: string, amount: Cents): Promise<boolean>;
  /** Only that of one order in it. */
  giveBackDiscountOf(orderId: string, at: Date): Promise<void>;
  setPayment(
    id: string,
    change: {
      readonly paymentId?: string;
      readonly card?: CardSeen;
      readonly declines?: number;
      readonly paying?: Paying | null;
    },
  ): Promise<void>;
  setStatus(id: string, status: CheckoutRecord["status"], at: Date): Promise<void>;
  /** Started before this moment and still not paid, and nobody has pressed "Pay" since `pressed`. */
  unfinished(o: {
    readonly before: Date;
    readonly pressed: Date;
  }): Promise<{ readonly id: string; readonly paymentId: string | null }[]>;
  /** Somebody pressed "Pay" before this moment, and we never heard how it ended. */
  inTheAir(before: Date): Promise<{ readonly id: string; readonly paymentId: string | null }[]>;
  /** What this person has begun to pay, in all their windows. Locks it until the transaction ends. */
  openOf(userId: string): Promise<
    {
      readonly id: string;
      readonly paymentId: string | null;
      readonly isPaying: boolean;
      /** The next one of a regular order. */
      readonly isTurn: boolean;
    }[]
  >;
  /** The first order at a shop decides for good who brought this customer. */
  rememberWhoBrought(checkoutId: string, at: Date): Promise<void>;
}

export interface OrderRecord extends OrderState {
  readonly id: string;
  readonly number: string;
  readonly checkoutId: string;
  readonly shop: MenuShop;
  readonly person: Person;
  readonly pickupName: string | null;
  /** The same name as the counter reads it: in letters that somebody there can call out, or the number in place of an insult. */
  readonly counterName: string;
  readonly shipTo: Address | null;
  readonly roastId: string | null;
  readonly roastOn: PlainDate | null;
  /** What we have promised: the hour of its roast, or the new one that the shop has named. */
  readonly pickupFrom: Date | null;
  /** The shop needed longer once already. */
  readonly newTime: boolean;
  readonly boxesLeaveAt: Date | null;
  /** "Later tonight": we ask at this hour about the first roast that somebody still has to confirm. */
  readonly askAgainAt: Date | null;
  /** A box should be with the mail on this day. */
  readonly leavesOn: PlainDate | null;
  readonly holdUntil: PlainDate | null;
  readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
  readonly coffee: Cents;
  /** When its bag came onto the shelf. null: it is not there yet. */
  readonly readyAt: Date | null;
  /** Our discount and points in it. */
  readonly ours: Cents;
  readonly shipping: Cents;
  readonly tax: Cents;
  readonly total: Cents;
  readonly commission: Cents;
  readonly cardFee: Cents;
  readonly taxFiledBy: "roastery" | "eightblocks";
  /** What it was paid with, what that was worth, and what it brings once they have the coffee. */
  readonly points: { readonly used: number; readonly cents: Cents; readonly brings: number };
  readonly acquisition: "platform" | "roastery";
  readonly orderSeq: "first" | "repeat";
  readonly isTest: boolean;
  /** A test order of the made-up shop. Its own pages show it like any other one (`isOwnTest`). */
  readonly isSample: boolean;
  readonly placedAt: Date | null;
  readonly releasedAt: Date | null;
  readonly newBag: {
    readonly forOrderId: string;
    readonly on: "roastery" | "platform";
    /** null: it came after a stopped roast. */
    readonly reportId: string | null;
  } | null;
  /** Who pays its next label. null: whoever paid the postage, or a shop that ships for free. */
  readonly labelOn: "roastery" | "platform" | null;
  /** Somebody else drinks it (Web 12.9). The customer is still whoever paid. */
  readonly gift: GiftOfOrder | null;
  /** What is in it now. */
  readonly items: readonly OrderItem[];
  /** What was bought, too, and it goes on without: the money for it went back before the shop gave the order away. */
  readonly without: readonly LeftOut[];
  /** Lines of which nothing is left in it, so their quantity is 0. A report about one of them still has to end. */
  readonly gone: readonly OrderItem[];
}

/** Bags of one line that nobody could make, or find. */
export interface LeftOut {
  /** The line. Some of its bags can still be in the order. */
  readonly id: string;
  readonly variantId: string;
  readonly name: string;
  readonly size: string;
  readonly grind: string;
  readonly bags: number;
  readonly price: Cents;
}

export interface OrderItem {
  readonly id: string;
  readonly variantId: string;
  readonly productId: string;
  readonly name: string;
  readonly size: string;
  readonly grams: number;
  readonly grind: string;
  /** So many bags are in the order, always at least one. */
  readonly quantity: number;
  /** For so many of them a new bag was made, in an order of its own. */
  readonly replaced: number;
  /** And so many went back as money. Whoever has got something for a bag gets nothing more for it (`openBags`). */
  readonly moneyBack: number;
  readonly price: Cents;
  /** The roast that makes it. With "one trip" (Web 2.8) not always that of the order. null: from the shelf, or its money went back. */
  readonly roastId: string | null;
  /** The day of that roast. */
  readonly roastOn: PlainDate | null;
  /** The day its bag was roasted, once we know it. */
  readonly roastedOn: PlainDate | null;
  /** When somebody said so. An undo takes back what the tap of the last ten minutes has said. */
  readonly saidRoastedAt: Date | null;
  /** The coffees of a set, as it was when it was sold. Empty for a coffee. */
  readonly madeOf: readonly { readonly productId: string; readonly name: string; readonly grams: number }[];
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
  readonly readyBy?: Date | null;
  readonly holdUntil?: PlainDate | null;
  readonly fulfilledAt?: Date | null;
  readonly fulfillment?: "pickup" | "shipping";
  readonly pickupName?: string | null;
  readonly shipTo?: Address | null;
  readonly arrives?: { readonly from: PlainDate; readonly until: PlainDate } | null;
  readonly labelOn?: "roastery" | "platform" | null;
  readonly leavesOn?: PlainDate | null;
  readonly waitsForAddress?: boolean;
}

export interface NewBagOrder {
  /** The order that was paid. */
  readonly for: OrderRecord;
  /** The one that went wrong: same way, same name, same address. */
  readonly like: OrderRecord;
  readonly number: string;
  readonly because: { readonly reportId: string } | { readonly stopId: string };
  readonly on: "roastery" | "platform";
  readonly roast: { readonly id: string; readonly roastOn: PlainDate; readonly orderBy: Date };
  readonly arrives: { readonly from: PlainDate; readonly until: PlainDate } | null;
  readonly leavesOn: PlainDate | null;
  readonly items: readonly { readonly item: OrderItem; readonly bags: number; readonly roastId: string }[];
  readonly shopGets: Cents;
  readonly at: Date;
}

export interface Orders {
  /** Locks it until the transaction ends. Only an order that `who` may see: their own, or one of their shop. */
  get(ref: { readonly number: string } | { readonly id: string }): Promise<OrderRecord>;
  /** What is true about it right now (`orderNow`). */
  stateOf(order: OrderRecord): Promise<OrderNow>;
  ofCheckout(checkoutId: string): Promise<OrderRecord[]>;
  /** Orders with a bag in this roast, in these states. Their own day can be that of a later one ("one trip", Web 2.8). */
  ofRoast(roastId: string, statuses: readonly OrderStatus[]): Promise<OrderRecord[]>;
  /**
   * Writes a step into the order and its history. `applyAction` has decided it. If somebody else was faster,
   * the order is not in `from` anymore, and nothing happens: `ChangedMeanwhile`.
   */
  step(
    order: OrderRecord,
    step: {
      readonly to: OrderStatus;
      readonly event: OrderEventKind;
      readonly at: Date;
      readonly by: By;
      readonly proof?: "name" | "code" | "qr" | "count";
      readonly note?: string;
      readonly change?: OrderChange;
    },
  ): Promise<void>;
  changeItem(
    itemId: string,
    change: {
      readonly grind?: string;
      readonly roastId?: string | null;
      readonly roastedOn?: PlainDate | null;
      readonly saidRoastedAt?: Date | null;
      readonly variantId?: string;
      readonly name?: string;
      readonly size?: string;
      readonly grams?: number | null;
      readonly price?: Cents;
    },
  ): Promise<void>;
  /** A similar coffee costs more, and we pay the difference: like a discount, and the shop gets its price. */
  payDifference(order: OrderRecord, amount: Cents, at: Date): Promise<void>;
  /** Four letters and numbers, for a friend or for a shop that wants a code. */
  codeIs(orderId: string, typed: string): Promise<boolean>;
  needsCode(orderId: string): Promise<boolean>;
  /** Paid, not picked up and not in the mail, and its promised time is over or near. */
  waiting(now: Date): Promise<string[]>;
  /** On the shelf, and the last day is today or was before. */
  heldUntilBefore(now: Date): Promise<string[]>;
  /**
   * What is said about it. `open`: a question to the customer or to the shop, a report that one of us reads, or a stopped roast waits for an
   * answer, and until then no clock runs on a bag on the shelf. Otherwise when the last of these had its answer.
   */
  lastWord(orderId: string): Promise<"open" | Date | null>;
  /** Bags that wait for somebody. Not those about which something is `open`. */
  onTheShelf(): Promise<
    {
      readonly id: string;
      readonly shopId: string;
      readonly readyOn: PlainDate;
      readonly holdUntil: PlainDate;
      readonly timeZone: string;
    }[]
  >;
  /** Something happened that is no step, for example an email that came back. */
  note(orderId: string, event: OrderEventKind, at: Date, by: By, note?: string): Promise<void>;
  /** Takes bags off the shelf. Returns the lines for which somebody else was faster: their bags are gone. */
  takeFromShelf(order: OrderRecord): Promise<readonly string[]>;
  /** Anybody can buy the bags of a cancelled order again, except those that somebody has set aside (`setAsideOf`). */
  putBackOnShelf(order: OrderRecord): Promise<void>;
  /** The lines of which a bag stands apart already, with a name on it (`tickPacked`). */
  setAsideOf(orderId: string): Promise<readonly string[]>;
  /** Too many bags in its roast after all, because two people paid in the same moment. Returns the lines without a place in it. */
  withoutRoom(order: OrderRecord): Promise<readonly string[]>;
  /** What the shop will get, waiting until the coffee is with the customer. */
  owe(order: OrderRecord, amount: Cents): Promise<void>;
  /** The name in letters that the counter can read. */
  nameForCounter(orderId: string, name: string): Promise<void>;
  /** The bag is off the shelf. False: somebody has said so already. */
  offShelf(orderId: string, by: string, at: Date): Promise<boolean>;
  /** An insult: the number of the order stands in its place. */
  hideName(orderId: string): Promise<void>;
  /** The shop needs longer, and has said until when (roasters 2.12). */
  promise(orderId: string, at: Date): Promise<void>;
  /** Who pays the next label, because the postage of the customer is gone. */
  labelIsOn(orderId: string, who: "roastery" | "platform"): Promise<void>;
  /** Its last day is a day on which the door stays closed. */
  keepUntil(orderId: string, day: PlainDate): Promise<void>;
  /** The shop has given somebody another bag from the ready ones. */
  takeReadyBag(variantId: string, bags: number): Promise<void>;
  /** The money of an order is released once. */
  release(orderId: string, at: Date): Promise<boolean>;
  takeBackRelease(orderId: string): Promise<void>;
  /** What the shop has got, or gets with its next payout, for an order that has left. */
  gotFor(orderId: string): Promise<Cents>;
  tasteAnswer(o: {
    readonly order: OrderRecord;
    readonly item: OrderItem;
    readonly again: boolean;
    readonly because: NotAgainBecause | null;
    readonly note: string | null;
    readonly at: Date;
  }): Promise<void>;
  /** Numbers of all orders in this payment. */
  numbersIn(checkoutId: string): Promise<string[]>;
  addNewBag(bag: NewBagOrder): Promise<{ readonly id: string }>;
  /** A new bag is not made after all. What the shop would have got for it. */
  takeBackOwed(orderId: string, share?: { readonly part: Cents; readonly of: Cents }): Promise<Cents>;
  /** Money went back for these bags. */
  settledWithMoney(some: readonly { readonly item: OrderItem; readonly bags: number }[]): Promise<void>;
  /** The order goes on without these bags (`OrderRecord.without`). No roast makes them anymore. */
  leaveOut(
    orderId: string,
    some: readonly { readonly item: OrderItem; readonly bags: number }[],
    /** Their money went back before (`settledWithMoney`). */
    o?: { readonly werePaidBack: boolean },
  ): Promise<void>;
}

/** One shop, as far as its own team changes it. */
export interface ShopState {
  readonly id: string;
  readonly name: string;
  readonly status: "page_only" | "onboarding" | "active" | "paused" | "offboarded";
  readonly timeZone: string;
}
export interface Shops {
  /** Locks it. */
  get(id: string): Promise<ShopState>;
  /** Which day it is there. */
  todayAt(id: string, now: Date): Promise<PlainDate>;
  /** A shop with a team, by the word in its address. */
  withSlug(slug: string): Promise<{ readonly id: string } | null>;
  /** On a break already: it has another end now, or only another line for the customers. "never": nothing opens there again. */
  pause(
    id: string,
    o: { readonly at: Date; readonly until: PlainDate | null; readonly note: string | null },
  ): Promise<"begins" | "another_day" | "same_day" | "never">;
  /** "never": it has left, or gave notice and its last day for new orders is over. Then nothing opens again. */
  resume(id: string): Promise<"now" | "already" | "never">;
  paused(): Promise<
    {
      readonly id: string;
      readonly timeZone: string;
      readonly at: Date;
      readonly until: PlainDate | null;
      /** Its end was changed. */
      readonly changedAt: Date | null;
      readonly remindedAt: Date | null;
    }[]
  >;
  reminded(id: string, at: Date): Promise<void>;
}

/** Orders that never count (Web 7.22). */
export interface TestOrders {
  /** The number of the one that is still there. */
  openAt(roasteryId: string): Promise<string | null>;
  place(o: {
    readonly by: string;
    readonly coffee: MenuCoffee;
    readonly size: MenuSize;
    readonly roast: OpenRoast | null;
    readonly at: Date;
  }): Promise<{ readonly checkoutId: string; readonly orderId: string; readonly number: string }>;
  remove(checkoutId: string): Promise<void>;
  removeBefore(at: Date): Promise<number>;
}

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
  openOf(orderId: string): Promise<OpenChoice | null>;
  last(orderId: string): Promise<{
    readonly kind: ChoiceKind;
    readonly askedAt: Date;
    /** When they said "I wait", or said nothing where that means it. null: something else, or the question was over before. */
    readonly waitsSince: Date | null;
    readonly offers: Readonly<Record<string, string>>;
  } | null>;
  answer(id: string, option: ChoiceOption, at: Date): Promise<void>;
  /** If a question is open, it ends with this. "outdated": something else happened first. */
  close(orderId: string, how: ChoiceOption | "outdated", at: Date): Promise<void>;
  due(now: Date): Promise<{ readonly orderId: string }[]>;
  /** We learned more, and offer something else. */
  change(
    id: string,
    o: {
      readonly options: readonly ChoiceOption[];
      readonly offers: Readonly<Record<string, string>>;
      /** They get more time. */
      readonly answerBy?: Date;
    },
  ): Promise<void>;
}

export interface NewRefund {
  readonly orderId: string;
  readonly parts: RefundParts;
  readonly reason: RefundReason;
  readonly undoesSale: boolean;
  readonly commissionBack: Cents;
  readonly cardFeeBack: Cents;
  /** So much of the postage has bought a label, and the shop was at fault. */
  readonly postageOnShop: Cents;
  readonly statementBy: PlainDate;
  readonly by: string;
  readonly at: Date;
  readonly reportId: string | null;
  readonly postagePaymentId: string | null;
  /** 1: decided about the report. 2: after "Ask us to look again". 0: nobody decided, its new bag did not come. */
  readonly look: 0 | 1 | 2;
  /** Whose bags it is for, when they came in place of others. */
  readonly newBagId?: string | null;
  /** Their bank gave it to them, so we send nothing. */
  readonly byTheirBank?: boolean | undefined;
}
export interface RefundRecord {
  readonly id: string;
  readonly orderId: string;
  readonly checkoutId: string;
  readonly amount: Cents;
  readonly status: "waiting" | "sent" | "arrived" | "failed" | "by_their_bank";
  /** The payment it comes from: the first one, or that of the postage. */
  readonly paymentId: string | null;
}
export interface Refunds {
  /**
   * What went back from the first payment of this order so far. Also what the bank sent back to us, because the card is closed: we owe
   * it another way, and the next refund must not give it once more.
   */
  given(orderId: string): Promise<GivenSoFar>;
  /** How much of it was for the bags of this new order. At list price. */
  givenForNewBag(orderId: string): Promise<Cents>;
  add(refund: NewRefund): Promise<{ readonly id: string }>;
  get(id: string): Promise<RefundRecord>;
  sent(id: string, stripeId: string): Promise<void>;
  arrived(stripeId: string, ourId: string | null): Promise<void>;
  /** null: we had heard it before. */
  failed(stripeId: string, ourId: string | null, at: Date): Promise<RefundRecord | null>;
  /** One of us has paid what came back. False: it did not come back, or somebody was faster. */
  otherWay(id: string, o: { readonly by: string; readonly how: string; readonly at: Date }): Promise<boolean>;
}

export interface GivenSoFar extends GivenBefore {
  /** Without what was for a new bag of it. At list price. */
  readonly forItself: Cents;
}

export interface PostagePayments {
  open(o: {
    readonly orderId: string;
    readonly because: PostageBecause;
    readonly shipTo: Address;
    readonly amount: Cents;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  /** Locks it. */
  get(id: string): Promise<{
    readonly id: string;
    readonly orderId: string;
    readonly because: PostageBecause;
    readonly shipTo: Address;
    readonly amount: Cents;
    readonly status: "open" | "paid" | "failed";
  }>;
  /** The one that is not paid and not over. */
  openOf(
    orderId: string,
  ): Promise<{ readonly id: string; readonly paymentId: string | null; readonly since: Date } | null>;
  setPayment(id: string, paymentId: string): Promise<void>;
  paid(id: string, paymentId: string, at: Date): Promise<void>;
  failed(id: string): Promise<void>;
  paidFor(orderId: string): Promise<{ readonly id: string; readonly left: Cents }[]>;
  unfinished(before: Date): Promise<{ readonly id: string; readonly paymentId: string | null }[]>;
}

export interface Roasts {
  /** Locks it. */
  get(id: string): Promise<RoastRecord>;
  shopOf(id: string): Promise<MenuShop>;
  /** The one on this day, also when it is done. Not one that is off. */
  on(roasteryId: string, day: PlainDate): Promise<RoastRecord | null>;
  /** Not those where a regular order still has to be paid, unless its orders closed before `waitsFrom`. */
  toClose(now: Date, waitsFrom: Date): Promise<string[]>;
  set(
    id: string,
    change: {
      readonly status: Exclude<RoastRecord["status"], "cancelled">;
      readonly roastedAt: Date | null;
      readonly roastedBy: string | null;
    },
  ): Promise<void>;
  /** Somebody has said already that some of it is roasted: for customers, for cafés or for the shop itself. */
  isMade(id: string): Promise<boolean>;
  /** The same as `sayRoasted` of cafés, for what the shop has typed for itself. Returns how many lines of this roast wait for another word. */
  sayOwn(o: {
    readonly roastId: string;
    readonly of: readonly string[] | null;
    readonly on: PlainDate;
    readonly at: Date;
  }): Promise<number>;
  takeOwnBack(o: { readonly roastId: string; readonly since: Date; readonly until: Date }): Promise<number>;
  /**
   * What the shop has typed for itself and is not roasted, and orders of cafés with such a bag, go into another roast. null: into none, and the cafés
   * into the next one that fits (`followRoast`).
   */
  restOf(id: string, to: string | null): Promise<void>;
  /** It does not happen, and its day stays empty. "moved": its bags are in another one. */
  callOff(id: string, because: "called_off" | "moved"): Promise<void>;
  /**
   * The day it leaves stays empty, too: the plan of the shop does not put another one there. `someStays`: a part of it is made, so it stays where it is,
   * and the rest gets a roast of its own on the new day.
   */
  move(
    id: string,
    to: {
      readonly roastOn: PlainDate;
      readonly orderBy: Date;
      readonly pickupFrom: Date;
      readonly boxesLeaveAt: Date;
      readonly reason: "repair" | "illness" | "green_late" | "other";
      readonly note: string | null;
      readonly at: Date;
      readonly someStays: boolean;
    },
  ): Promise<RoastRecord>;
  /** "Later tonight": then we ask once more. */
  askAgain(id: string, at: Date): Promise<void>;
  /** This shop roasts after closing. From now on we ask at nine. */
  roastsLate(shopId: string): Promise<void>;
  /** Orders for it close now, and what a regular order has told its customer already is charged now. */
  closeEarly(id: string, at: Date): Promise<void>;
  /**
   * The day on the newest bags of this coffee that can still stand in the shop. Those of a stopped roast do not count, because nobody gives them away.
   * `parts`: of a set, its coffees. null: there are no others.
   */
  lastOf(productId: string, parts: readonly string[]): Promise<PlainDate | null>;
  /** Their own bags in this roast. Zero takes the line out. */
  setExtra(line: {
    readonly roastId: string;
    readonly productId: string;
    readonly place: "website" | "wholesale" | "shelf";
    readonly grams: number;
    readonly by: string;
    readonly at: Date;
  }): Promise<void>;
}

export interface Boxes {
  add(o: {
    readonly orderId: string;
    readonly grams: number;
    readonly size: BoxSize;
    readonly paidBy: BoxRecord["paidBy"];
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  /** The boxes a shop has measured. */
  sizesOf(roasteryId: string): Promise<OwnBox[]>;
  keepSize(o: {
    readonly shopId: string;
    readonly box: OwnBox;
    readonly by: string;
    readonly at: Date;
  }): Promise<void>;
  get(id: string): Promise<BoxRecord>;
  /** A box that is bought, on its way, or coming back. */
  openOf(orderId: string): Promise<BoxRecord | null>;
  byTracking(trackingNumber: string): Promise<BoxRecord | null>;
  /** By the number of the label service. */
  byRef(ref: string): Promise<BoxRecord | null>;
  /** Writes down what the mail measured. Returns what the same bill said before: nothing, if it is new. */
  corrected(boxId: string, shopId: string, news: BoxMeasured, at: Date): Promise<number>;
  /** How many labels of this shop cost more than they said, since then. */
  correctedSince(shopId: string, since: Date): Promise<number>;
  /** The newest one, whatever became of it. */
  last(orderId: string): Promise<BoxRecord | null>;
  /** We ask the mail for the money. Twice for one box is once. */
  claim(boxId: string, claim: CarrierClaim): Promise<void>;
  /** What the customer paid for postage and no label has used yet. */
  postageLeft(orderIds: readonly string[]): Promise<ReadonlyMap<string, Cents>>;
  /** The label service knows the box by this number. If two asked at once, the first number counts: it is the answer. */
  prepared(id: string, ref: string): Promise<string>;
  /** False: it was called off meanwhile, or it is there already. */
  bought(id: string, label: LabelBought, at: Date): Promise<boolean>;
  /** False: the mail has it already. */
  cancelled(id: string): Promise<boolean>;
  heard(id: string, means: BoxMeans, news: BoxNews): Promise<void>;
  /** It was called off, and it is on a box after all. */
  countAgain(id: string): Promise<void>;
  /** This label was called off and used all the same, beside the one that counts. True: this is new. */
  wentAnyway(id: string, at: Date): Promise<boolean>;
  /** The box is back and its story is over: another one follows, or the bag waits at the shop. */
  close(orderId: string): Promise<void>;
  /** Orders whose box is under way, if we have heard of it since then. */
  onTheWay(heardSince: Date): Promise<string[]>;
  /** Boxes with a label that we have not heard of since then. */
  silentSince(before: Date): Promise<{ readonly id: string; readonly ref: string }[]>;
  /** We know how it stands. */
  heardOf(id: string, at: Date): Promise<void>;
  /** Orders that are over, with a label from before then that the mail has never seen. */
  neverUsed(before: Date): Promise<string[]>;
  /** Labels of this shop that the mail has not scanned yet. */
  printedAt(roasteryId: string): Promise<{ readonly id: string; readonly labelRef: string }[]>;
  /** The mail is asked once for each day. Asking again gives the same row. */
  collect(o: {
    readonly roasteryId: string;
    readonly on: PlainDate;
    readonly boxes: number;
    readonly by: string;
    readonly at: Date;
  }): Promise<{ readonly id: string; readonly confirmation: string | null }>;
  collectConfirmed(id: string, confirmation: string): Promise<void>;
}

export interface Books {
  write(
    entry: Entry,
    about: {
      readonly roasteryId?: string;
      readonly checkoutId?: string;
      readonly orderId?: string;
      readonly memo?: string;
      /** The entry is this payout itself, so no later one may pay its lines again. */
      readonly payoutId?: string;
      /**
       * What it is about at the payment company: their payment, our refund, our payout, their dispute. Every entry that
       * moves money there has one, and every night it is looked for in their list.
       */
      readonly ref?: string;
      readonly at: Date;
    },
  ): Promise<void>;
  /** What was booked about one thing at the payment company, or for one order. The oldest first. */
  entries(o: {
    readonly ref?: string;
    readonly orderId?: string;
    readonly kinds: readonly EntryKind[];
  }): Promise<Entry[]>;
  /** What stands on one of our own accounts. Above zero is a debit. */
  balance(account: Account): Promise<number>;
}

/** What one of us, or a rule, turns off on a bad day (Web 10.22). */
export interface Switches {
  isOn(key: SwitchKey): Promise<boolean>;
  /** The address of one of us, or "the books". null: it is on. */
  stoppedBy(key: SwitchKey): Promise<string | null>;
  /** What stands beside it: the line on every page, the oldest app. */
  value(key: SwitchKey): Promise<string | null>;
  set(
    key: SwitchKey,
    to: { readonly on: boolean; readonly by: string; readonly at: Date; readonly value?: string | null },
  ): Promise<void>;
}
export type SwitchKey =
  | "take_orders"
  | "take_payments"
  | "send_payouts"
  | "send_messages"
  | "first_order_discount"
  | "text_messages"
  | "min_app_version"
  | "min_roaster_app_version"
  | "banner";

/** A message is a row before it is an email, saved with the change it tells about. Only ids, never an amount. */
export interface Outbox {
  add(message: Message, at?: Date): Promise<void>;
}

/** What the worker does later. `docs/JOBS_AND_MESSAGES.md` says when each email goes out. */
export type Message =
  | { readonly kind: "email"; readonly email: string; readonly about: Readonly<Record<string, string>> }
  /** Somebody has answered a notice of the team, so it leaves the other phones. `by`: who it was. */
  | {
      readonly kind: "note_over";
      readonly about: { readonly shopId: string; readonly key: string; readonly by: string };
    }
  /** Something about this order has changed, and it stands on a lock screen, or could begin there (App C.1). */
  | { readonly kind: "live"; readonly about: { readonly orderId: string } }
  /** The same for one that is a card in somebody's wallet (App 5.10). */
  | { readonly kind: "wallet"; readonly about: { readonly orderId: string } }
  /** Something that our widgets show has changed for this customer. */
  | { readonly kind: "widgets"; readonly about: { readonly userId: string } }
  | { readonly kind: "refund"; readonly about: { readonly refundId: string } }
  | { readonly kind: "label"; readonly about: { readonly shipmentId: string } }
  /** Nobody uses it. The label service gives its price back. */
  | { readonly kind: "label_back"; readonly about: { readonly ref: string } }
  /** The mail was silent when an address was typed. About an order, or about a checkout that is not paid yet. */
  | { readonly kind: "check_address"; readonly about: Readonly<Record<string, string>> }
  | { readonly kind: "payout"; readonly about: { readonly payoutId: string } }
  /** We ring a shop that somebody claims (Web 6.16). */
  | { readonly kind: "call"; readonly about: { readonly claimId: string; readonly round: string } }
  | { readonly kind: "remove_files"; readonly about: { readonly keys: string } }
  /** A shop begins to ship, or it moved. What does a box cost from there? */
  | { readonly kind: "postage"; readonly about: { readonly shopId: string } }
  /** Our answer to a bank (Web 10.5). */
  | { readonly kind: "dispute"; readonly about: { readonly disputeId: string } }
  /** Nobody wants what the bank keeps ready for a regular order. */
  | { readonly kind: "let_go"; readonly about: { readonly paymentId: string } }
  /** Somebody deleted their account. Their cards at the payment company go, too. */
  | { readonly kind: "forget_cards"; readonly about: { readonly holder: string } }
  /** Somebody wrote to a shop's address for invoices (Web 17.3). */
  | { readonly kind: "letter"; readonly about: { readonly letterId: string; readonly shopId: string } }
  | {
      readonly kind: "letter_paper";
      readonly about: Readonly<Record<"letterId" | "paperId" | "shopId", string>>;
    }
  | { readonly kind: "their_picture"; readonly about: { readonly coffeeId: string; readonly url: string } }
  /** Where a listing from our own list is on the map (Web 10.9). */
  | { readonly kind: "map_point"; readonly about: { readonly listing: string } }
  /** A shop has just connected its store, its register or its bank (Web 18.6). */
  | { readonly kind: "pull"; readonly about: { readonly connectionId: string; readonly shopId: string } }
  | { readonly kind: "alarm"; readonly about: Readonly<Record<string, string>> };

export interface Problems {
  counts(o: {
    readonly person: Person;
    readonly productId: string | null;
    readonly roastedOn: PlainDate | null;
    readonly at: Date;
    /** This report does not count. */
    readonly without: string | null;
  }): Promise<{
    /** In the last 90 days. */
    readonly byCustomer: number;
    /** From other orders, about the same coffee of the same roast. */
    readonly aboutRoast: number;
    /** The day of their one refund for taste. */
    readonly tasteRefundOn: PlainDate | null;
  }>;
  /** The same report that is still open. */
  openLike(
    orderId: string,
    itemId: string | null,
    kind: ProblemKind,
  ): Promise<{
    readonly id: string;
    readonly state: ReportNow;
    readonly photos: readonly string[];
  } | null>;
  add(report: NewReport): Promise<{ readonly id: string }>;
  /** A tip was tried, or the photo came. */
  goOn(
    id: string,
    change: {
      readonly status: ReportStatus;
      readonly bags: number;
      readonly wants: string;
      readonly amount: number;
      readonly note: string | null;
      readonly answers: Readonly<Record<string, string>>;
      readonly photos: readonly string[];
      readonly decidedBy: string | null;
      readonly costOn: Payer | null;
      readonly phone: string | null;
      readonly at: Date;
    },
  ): Promise<void>;
  /** Locks it. */
  get(id: string): Promise<ReportRecord>;
  decide(
    id: string,
    decision: {
      readonly status: ReportStatus;
      readonly by: string | null;
      readonly costOn: Payer | null;
      readonly answer: string | null;
      readonly at: Date;
    },
  ): Promise<void>;
  lookAgain(
    id: string,
    o: { readonly note: string; readonly photos: readonly string[]; readonly at: Date },
  ): Promise<void>;
  /** This report has brought money in this look, or a new bag. */
  hasGiven(id: string, look: 1 | 2): Promise<boolean>;
  /** `unfinished`: the shop has never heard of it. */
  close(id: string, why: "turned_up" | "no_answer" | "unfinished", at: Date): Promise<void>;
  quietSince(since: Date): Promise<string[]>;
  /** Reports and conversations that wait for an answer of ours. */
  waitForUs(now: Date): Promise<readonly (ReportNow | TalkNow)[]>;
  askShop(o: {
    readonly reportId: string;
    readonly roasteryId: string;
    readonly answerBy: Date;
    readonly at: Date;
  }): Promise<void>;
  /** False: it was answered already. */
  answerShop(
    reportId: string,
    o: {
      readonly answer: ShopAnswer;
      readonly note: string | null;
      readonly by: string | null;
      readonly at: Date;
    },
  ): Promise<boolean>;
  unanswered(now: Date): Promise<string[]>;
  addOwn(roasteryId: string, by: string, problem: OwnProblem, at: Date): Promise<{ readonly id: string }>;
  shopSays(
    id: string,
    o: {
      readonly agrees: boolean;
      readonly note: string | null;
      readonly photos: readonly string[];
      readonly at: Date;
    },
  ): Promise<void>;
}

export interface Stops {
  running(productId: string, roastedOn: PlainDate, kind: StopRecord["kind"]): Promise<StopRecord | null>;
  add(stop: NewStop): Promise<StopRecord>;
  /** Locks it. */
  get(id: string): Promise<StopRecord>;
  /** Also the sets with this coffee in them. */
  takeOffShelf(productId: string, roastedOn: PlainDate): Promise<void>;
  /** Whether this coffee, or one in this set, was stopped for bags of this day. */
  isStopped(productId: string, roastedOn: PlainDate): Promise<boolean>;
  /**
   * Paid orders with bags of this roast that are not over. `alsoRefunded`: and those whose bags left the shop before all of their money went
   * back. `open`: bags for which nobody got anything yet.
   */
  whoHasIt(
    productId: string,
    roastedOn: PlainDate,
    o: { readonly alsoRefunded: boolean },
  ): Promise<{ readonly orderId: string; readonly bags: number; readonly open: number }[]>;
  addOrder(stopId: string, orderId: string, bags: number): Promise<void>;
  /** Orders with bags of a stopped roast that were not known to be from it when it was stopped. The same numbers as in `whoHasIt`. */
  notCounted(): Promise<
    {
      readonly stopId: string;
      readonly orderId: string;
      readonly bags: number;
      readonly open: number;
    }[]
  >;
  told(
    id: string,
    o: { readonly message: string; readonly at: Date; readonly chooseBy: PlainDate },
  ): Promise<void>;
  /** Everybody but the one whose report began it. */
  toTell(stopId: string): Promise<{ readonly orderId: string }[]>;
  choiceOf(stopId: string, orderId: string): Promise<StopChoice | null>;
  /** The stops for which this order has not been settled in any way. */
  openOf(orderId: string): Promise<readonly StopRecord[]>;
  choose(
    stopId: string,
    orderId: string,
    option: StopChoice,
    by: "customer" | "time",
    at: Date,
  ): Promise<void>;
  /** Everybody who had our email about it, whatever they chose. */
  whoWasTold(stopId: string): Promise<readonly string[]>;
  /** People were told, and have not chosen. Also when the coffee is fine again: it was a promise. */
  waiting(): Promise<
    {
      readonly stopId: string;
      readonly orderId: string;
      readonly kind: StopRecord["kind"];
      readonly toldAt: Date;
      readonly chooseBy: PlainDate;
      readonly timeZone: string;
    }[]
  >;
  reopen(id: string, at: Date): Promise<void>;
  /**
   * A tablet without a signal handed this order over after a stop that it did not know of. So the bag is with them, and did not stay in the shop.
   * `isGone` false: it was a wrong tap, and the bag is there.
   */
  gaveAway(orderId: string, isGone: boolean): Promise<void>;
  /** None of its bags is from that roast anymore, and its customer has heard nothing. */
  removeOrder(stopId: string, orderId: string): Promise<void>;
  /** All that run for a bag of this order. */
  runningOn(orderId: string): Promise<readonly StopRecord[]>;
  /** Who was told after this moment, has not opened it, and still has to know. */
  notOpened(since: Date): Promise<
    readonly {
      readonly stopId: string;
      readonly orderId: string;
      readonly kind: StopRecord["kind"];
      readonly toldAt: Date;
      readonly timeZone: string;
    }[]
  >;
  /** The lines of this order whose bags must not leave the shop. `before`: only by stops from before this moment. */
  heldBack(orderId: string, before?: Date): Promise<readonly string[]>;
  /** The stop that keeps a bag of this order in the shop. null: none does. */
  whyHeldBack(orderId: string): Promise<{
    readonly stopId: string;
    readonly kind: "safety" | "quality";
    readonly stoppedAt: Date;
    /** It was a false alarm, and somebody has not chosen yet. */
    readonly isFineAgain: boolean;
  } | null>;
  /** One line of what is left to do. */
  tick(
    stop: Pick<StopRecord, "id" | "shopId">,
    step: "shelf" | "cafes" | "own_website" | "counter_sign" | "written_down",
    o: { readonly done: boolean; readonly note: string | null; readonly by: string; readonly at: Date },
  ): Promise<void>;
}

export type UploadKind = "problem" | "evidence" | "coffee" | "shop" | "license" | "receipt" | "certificate";

/** Pictures and papers. The file is sent first and named here, and a row that nobody uses is deleted after two days. */
export interface Uploads {
  add(o: {
    readonly key: string;
    readonly kind: UploadKind;
    readonly roasteryId: string | null;
    readonly at: Date;
  }): Promise<{ readonly id: string }>;
  /** Their keys, if this person sent them for this. */
  use(ids: readonly string[], kind: UploadKind, at: Date): Promise<string[]>;
  /** Keys that nobody named since before this moment. */
  unused(before: Date): Promise<string[]>;
  forget(keys: readonly string[]): Promise<void>;
}
