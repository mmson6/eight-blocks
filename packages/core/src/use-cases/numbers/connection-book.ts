import type { BankPayment, PulledOrder } from "../../business/connected";
import type { CostKind } from "../../business/costs";
import type { SoldWhat } from "../../business/facts";
import type { FileOrder } from "../../business/sales-file";
import type { Cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import type { BroughtOrder } from "./desk";

// What the connected shop systems, registers and banks of a roaster leave with us (Web 18.6, 17.9).

export type ConnectionSource = "shopify" | "square" | "bank";
export type StoreKind = Exclude<ConnectionSource, "bank">;
export type ConnectedPlace = PulledOrder["place"];
/** silent: no answer. signed_out: they do not let us in any more. left: whoever connected it is not on the team now. */
export type ConnectionTrouble = "silent" | "signed_out" | "left";

export interface Connection {
  readonly id: string;
  readonly shopId: string;
  readonly source: ConnectionSource;
  readonly externalId: string;
  readonly name: string;
  readonly places: readonly ConnectedPlace[];
  readonly takesPeople: boolean;
  readonly startsOn: PlainDate;
  /** Everything until then is here. Null: the first reading is not through yet. */
  readonly pulledUntil: Date | null;
  /** A long reading goes on from here. */
  readonly readingFrom: Date | null;
  readonly trouble: { readonly why: ConnectionTrouble; readonly since: Date } | null;
  /** Everything is read and written with this person's rights. */
  readonly by: string;
}
export type NewConnection = Omit<Connection, "id" | "pulledUntil" | "readingFrom" | "trouble">;
export interface DueConnection {
  readonly id: string;
  readonly shopId: string;
  readonly source: ConnectionSource;
  readonly by: string;
  /** The shop does not sell here any more. Then the key goes back. */
  readonly shopLeft: boolean;
}
/** What speaks for one place of the shop, day by day. */
export interface Speaker {
  readonly fileId: string;
  readonly from: PlainDate;
  readonly until: PlainDate | null;
  readonly brought: number;
}
export type BankStatus = "waits" | "known" | "a_cost" | "not_a_cost";
/** What somebody has said about a payee once: "royal coffee" is green coffee. */
export type BankMemory = Readonly<Record<string, CostKind | "leave_out">>;
export interface BankRow extends BankPayment {
  readonly connectionId: string;
  readonly status: BankStatus;
}

export interface PersonHere {
  readonly name: string | null;
  readonly email: string;
  readonly firstOn: PlainDate | null;
  readonly lastOn: PlainDate | null;
  readonly orders: number;
  readonly cents: Cents;
  readonly bought: readonly string[];
}

export interface ConnectionBook {
  /** Those that run, the oldest first. */
  ofShop(shopId: string): Promise<Connection[]>;
  /** Null: it has ended, or it is none of theirs. */
  get(id: string): Promise<Connection | null>;
  /** Also one that has ended. */
  known(id: string): Promise<Connection>;
  /**
   * The same store once more keeps its history: only what was asked now is new. So does an account at the bank that has a new number
   * after somebody had to sign in there again.
   */
  open(c: NewConnection, at: Date): Promise<string>;
  /** Nobody has asked them since then. For the job. */
  due(before: Date): Promise<DueConnection[]>;
  /** False: somebody is asking right now. */
  begin(id: string, at: Date, before: Date): Promise<boolean>;
  /** `more`: the reading goes on from there, and at once. */
  answered(id: string, until: Date, more: boolean): Promise<void>;
  /** What is in this account. Returns what is in all of them together, or null as long as one does not say it. */
  balance(c: Pick<Connection, "id" | "shopId">, amount: Cents): Promise<Cents | null>;
  /** True: this trouble is new. */
  inTrouble(id: string, why: ConnectionTrouble, at: Date): Promise<boolean>;
  /** What still waits for a word goes with it. What came in stays. */
  end(id: string, at: Date): Promise<void>;
  /** Every shop that has this store or had it. For the news about its customers. */
  ofStore(
    source: ConnectionSource,
    externalId: string,
  ): Promise<readonly { readonly id: string; readonly shopId: string; readonly isOpen: boolean }[]>;
  /** What a customer of their store wants to know: what of them is here. Null: nothing. */
  person(shopId: string, email: string, timeZone: string): Promise<PersonHere | null>;
  /** The sums stay, and nobody can say any more whose they were. */
  forgetPerson(shopId: string, email: string): Promise<void>;
  /** Everybody whom we know only from this store. */
  forgetPeopleOf(c: { readonly id: string; readonly shopId: string }): Promise<void>;

  /** The keys, closed. Only our own code asks for them, and no page. */
  keepKeys(id: string, sealed: string, at: Date): Promise<void>;
  keys(id: string): Promise<string | null>;
  dropKeys(id: string): Promise<void>;

  /** The place counts from this day on. Known already: as it is. */
  speaker(
    c: Pick<Connection, "id" | "shopId" | "source" | "name" | "by">,
    place: ConnectedPlace,
    from: PlainDate,
    at: Date,
  ): Promise<Speaker>;
  /** It speaks until this day. What was typed about the same days is gone. */
  speaks(
    c: Pick<Connection, "shopId">,
    place: ConnectedPlace,
    s: Speaker,
    o: { readonly until: PlainDate | null; readonly about: readonly SoldWhat[]; readonly brought: number },
  ): Promise<void>;
  /** Something from there came in before, also as a file. So its owner has seen how we read it. */
  isKnown(shopId: string, source: StoreKind, place: ConnectedPlace): Promise<boolean>;
  /** Orders that wait for a word: all of them the first time, later those with a name that nobody has explained yet. */
  waiting(shopId: string): Promise<
    readonly {
      readonly fileId: string;
      readonly connectionId: string;
      readonly place: ConnectedPlace;
      readonly orders: readonly FileOrder[];
    }[]
  >;
  /** The same without the orders, for the nightly job: names of customers can stand in them. */
  waitingFiles(
    shopId: string,
  ): Promise<readonly { readonly fileId: string; readonly place: ConnectedPlace }[]>;
  /** An empty list: nothing waits any more. */
  keepWaiting(
    c: Pick<Connection, "id" | "shopId" | "source" | "name" | "by">,
    place: ConnectedPlace,
    orders: readonly FileOrder[],
    at: Date,
  ): Promise<void>;
  /**
   * New orders come in, one that has changed is written anew, and one that is gone goes. An order that a file has brought stays as it
   * is. Returns how many were not here.
   */
  take(
    shopId: string,
    place: ConnectedPlace,
    fileId: string,
    orders: readonly BroughtOrder[],
    gone: readonly string[],
    at: Date,
  ): Promise<number>;

  /**
   * Payments that are not here yet. Those that are stay as somebody has explained them, also when the bank gives them another number
   * after somebody had to sign in there again.
   */
  addPayments(
    c: Pick<Connection, "id" | "shopId">,
    all: readonly BankPayment[],
    at: Date,
  ): Promise<BankRow[]>;
  /** The newest first. */
  payments(shopId: string, status: BankStatus): Promise<BankRow[]>;
  settle(id: string, status: Exclude<BankStatus, "waits">, expenseId: string | null): Promise<void>;
  payees(shopId: string): Promise<BankMemory>;
  rememberPayee(shopId: string, key: string, as: CostKind | "leave_out", at: Date): Promise<void>;
  /** Costs that a payment of the bank belongs to already. */
  taken(shopId: string): Promise<ReadonlySet<string>>;
}
