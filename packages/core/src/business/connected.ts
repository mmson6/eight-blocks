import { type Cents, cents } from "../shared/money";
import { addDays, daysBetween, mondayOf, type PlainDate } from "../shared/plain-date";
import type { CostKind } from "./costs";
import {
  type FileOrder,
  type FileSales,
  type KnownCoffee,
  type NameMeans,
  nameKey,
  namesOf,
  type UnknownName,
} from "./sales-file";

// A shop system, a register or a bank that hands in its numbers by itself (Web 18.6, 17.9). What an order is worth is worked out
// where it is read. Here is what they have in common: from when on one counts, what has to wait for a word of the owner, and what
// a payment of the bank was for.

/** So far back a shop system lets a new app look, and more is not needed: older weeks come in as a file. */
export const SHOWN_DAYS = 60;
/** Every hour. A little less, so that the job of the next hour never finds it too early. */
export const PULL_EVERY_MINUTES = 55;
/** What changed shortly before the last answer can have been missed. */
export const OVERLAP_MINUTES = 15;
/** One hour without an answer happens. After a day the page says so. */
export const SILENT_HOURS = 24;

/**
 * The first day for which a connection speaks. What a file said stays, so it begins on the day after it. Without one it begins
 * with the first whole week that the other side still shows.
 */
export function speaksFrom(today: PlainDate, coveredUntil: PlainDate | null): PlainDate {
  const first = addDays(mondayOf(addDays(today, -SHOWN_DAYS)), 7);
  if (coveredUntil === null || coveredUntil < first) return first;
  return coveredUntil >= today ? today : addDays(coveredUntil, 1);
}

/** An order from a connection: like one in a file, and it can have become nothing meanwhile. */
export interface PulledOrder extends FileOrder {
  readonly place: "counter" | "website";
  /** Cancelled, never paid, or a test. If it was here, it goes. */
  readonly isGone: boolean;
}

/** The newest word about an order counts. */
export function newest(before: readonly FileOrder[], after: readonly FileOrder[]): FileOrder[] {
  const all = new Map(before.map((o) => [o.id, o]));
  for (const o of after) all.set(o.id, o);
  return [...all.values()].sort((a, b) =>
    a.on < b.on ? -1 : a.on > b.on ? 1 : (a.minutes ?? 0) - (b.minutes ?? 0),
  );
}

export const salesOf = (orders: readonly FileOrder[]): FileSales => ({
  orders,
  skipped: 0,
  unread: [],
  from: orders[0]?.on ?? null,
  until: orders.at(-1)?.on ?? null,
});

/** Orders whose names we know can be counted. One with a name that says nothing to us waits as a whole. */
export function sortOut(
  orders: readonly FileOrder[],
  coffees: readonly KnownCoffee[],
  said: Readonly<Record<string, NameMeans>>,
): {
  readonly ready: readonly FileOrder[];
  readonly waits: readonly FileOrder[];
  readonly means: ReadonlyMap<string, NameMeans>;
  readonly open: readonly UnknownName[];
} {
  const { known, open } = namesOf(salesOf(orders), coffees, said);
  const strange = new Set(open.map((n) => n.key));
  const waits = orders.filter((o) => o.lines.some((l) => strange.has(nameKey(l.name))));
  const held = new Set(waits.map((o) => o.id));
  return { ready: orders.filter((o) => !held.has(o.id)), waits, means: known, open };
}

/**
 * The last day of which we know everything: yesterday, or the day before the first order that waits for a word. Null: there is no
 * such day yet.
 */
export function speaksUntil(
  today: PlainDate,
  from: PlainDate,
  firstWaiting: PlainDate | null,
): PlainDate | null {
  const until = addDays(firstWaiting !== null && firstWaiting < today ? firstWaiting : today, -1);
  return until < from ? null : until;
}

// ---- the bank ---------------------------------------------------------------------------------------

/** Money that left the bank. */
export interface BankPayment {
  readonly id: string;
  readonly on: PlainDate;
  readonly amount: Cents;
  readonly description: string;
}
/** What a payment is for: a kind of cost, or nothing that the shop has to count. */
export type PaymentMeans = { readonly as: CostKind } | { readonly as: "leave_out" };

/** A payment as it is kept: `is` is our name for the row, `id` the name that the bank has given it. */
export interface PaymentHere extends BankPayment {
  readonly is: string;
}
/**
 * What the bank tells us now against what is here. After somebody had to sign in there again, the same payments can come with other
 * names. Day, amount and words tell them apart then, and two coffees on one day stay two.
 */
export function sortPayments(
  here: readonly PaymentHere[],
  told: readonly BankPayment[],
): {
  readonly fresh: readonly BankPayment[];
  readonly renamed: readonly { readonly is: string; readonly id: string }[];
} {
  const names = new Set(here.map((p) => p.id));
  const toldNames = new Set(told.map((p) => p.id));
  const looks = (p: BankPayment) => `${p.on} ${p.amount} ${p.description}`;
  // Only those that the bank does not call by their old name any more.
  const lost = new Map<string, PaymentHere[]>();
  for (const p of here) if (!toldNames.has(p.id)) lost.set(looks(p), [...(lost.get(looks(p)) ?? []), p]);
  const fresh: BankPayment[] = [];
  const renamed: { is: string; id: string }[] = [];
  for (const p of told) {
    if (names.has(p.id)) continue;
    const same = lost.get(looks(p))?.shift();
    if (same) renamed.push({ is: same.is, id: p.id });
    else fresh.push(p);
  }
  return { fresh, renamed };
}

/** Paying the bill of a card, or moving money from one account to the other. What was bought is a cost, and this is none. */
export const looksLikeMoving = (description: string): boolean =>
  /\b(credit c(ar|r)d|crcardpmt|card(member)? (serv|srvc|bill|pay|pmt)|epay(ment)?|transfer to|xfer|to savings|to checking)/i.test(
    description,
  );

const NOISE = new Set(
  "ach debit credit card purchase payment pmt pymt autopay online transfer to from the pos check chk web ppd ccd tel recurring visa mastercard mc des id co entry descr sec indn ref conf inc llc corp ltd company usa us".split(
    " ",
  ),
);
/**
 * Whom a line of the bank names, without numbers, dates and the words that every line has. The same payee is written almost the
 * same each time: "ACH DEBIT ROYAL COFFEE INC 041227 000931" and "ROYAL COFFEE INC ACH DEBIT 051327 001022".
 */
export const payeeKey = (description: string): string =>
  description
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ']/g, "")
    .split(/[^a-z]+/)
    .filter((w) => w.length > 1 && !NOISE.has(w))
    .slice(0, 3)
    .join(" ");

const SMALL = new Set(["of", "and", "the", "de", "la"]);
/** "Royal Coffee", as somebody would write it. */
export const payeeName = (description: string): string => {
  const key = payeeKey(description);
  if (key === "") return description.trim().slice(0, 60);
  return key
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
};

/** So many days lie between the day on a receipt and the day on which the bank moves the money. */
export const BANK_TAKES_DAYS = 7;

export interface CostHere {
  readonly id: string;
  readonly paidOn: PlainDate;
  readonly amount: Cents;
}
/** The cost that this payment paid, if it stands here already. The closest day wins, and nobody has paid the same thing twice. */
export function costOf(
  payment: Pick<BankPayment, "on" | "amount">,
  costs: readonly CostHere[],
  taken: ReadonlySet<string>,
): CostHere | null {
  const near = costs
    .filter((c) => c.amount === payment.amount && !taken.has(c.id))
    .map((c) => ({ c, days: daysBetween(c.paidOn, payment.on) }))
    // Somebody types a bill a day before it is paid, or a week after.
    .filter(({ days }) => days >= -3 && days <= BANK_TAKES_DAYS)
    .sort((a, b) => Math.abs(a.days) - Math.abs(b.days))[0];
  return near?.c ?? null;
}

export interface RegularHere {
  readonly id: string;
  readonly name: string;
  readonly category: CostKind;
  readonly amount: Cents;
  readonly nextOn: PlainDate;
}
/** The rent, the internet: something that was expected about now, and costs about as much. */
export function regularOf(
  payment: Pick<BankPayment, "on" | "amount" | "description">,
  regular: readonly RegularHere[],
): RegularHere | null {
  const said = payeeKey(payment.description).split(" ");
  const fits = regular.filter(
    (r) =>
      Math.abs(daysBetween(r.nextOn, payment.on)) <= BANK_TAKES_DAYS &&
      Math.abs(payment.amount - r.amount) <= Math.max(100, r.amount * 0.02),
  );
  const named = fits.find((r) =>
    payeeKey(r.name)
      .split(" ")
      .some((w) => w !== "" && said.includes(w)),
  );
  // To the cent on its day is enough without the name, if only one fits.
  const [only] = fits.filter((r) => r.amount === payment.amount);
  return named ?? (fits.length === 1 && only ? only : null);
}

/** A line of the bank below zero is money that left. What came in is no cost, and the pages know it from elsewhere. */
export const leftWith = (amount: number): Cents | null => (amount < 0 ? cents(-amount) : null);
