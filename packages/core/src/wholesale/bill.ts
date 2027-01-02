import { REMIND_AGAIN_DAYS, REMIND_LATE_DAYS, STOP_LATE_DAYS } from "../shared/limits";
import { applyRate, type Cents, cents, shareOut } from "../shared/money";
import { addDays, addMonths, daysBetween, firstOfMonth, monthOf, type PlainDate } from "../shared/plain-date";
import type { Pays } from "./terms";

// Bills. A delivery stands on one on the day it goes out, and never before.

export type BillStatus =
  /** The month is not over, and it still grows. */
  | "open"
  | "due"
  /** A bank transfer runs, or the business says that it has paid the roaster. */
  | "on_its_way"
  | "paid"
  /** Nothing is left on it. */
  | "void";

/** When the money for something that went out on this day is due. A monthly bill is due on the first of the next month. */
export const dueOn = (pays: Pays, payDays: number | null, wentOutOn: PlainDate): PlainDate =>
  pays === "delivery" ? addDays(wentOutOn, payDays ?? 0) : addMonths(firstOfMonth(monthOf(wentOutOn)), 1);

export const daysLate = (
  bill: { readonly status: BillStatus; readonly dueOn: PlainDate },
  today: PlainDate,
) => (bill.status === "due" ? Math.max(0, daysBetween(bill.dueOn, today)) : 0);

interface InList {
  readonly status: BillStatus;
  readonly dueOn: PlainDate;
  readonly paidAt: Date | null;
}
const PLACE: Readonly<Record<BillStatus, number>> = { on_its_way: 1, due: 2, open: 3, paid: 4, void: 5 };
/**
 * What somebody has to do something about comes first: late ones, then money that should arrive now, then due ones. Paid ones are
 * last, the newest of them first.
 */
export function byNeed(today: PlainDate): (a: InList, b: InList) => number {
  const place = (b: InList) => (daysLate(b, today) > 0 ? 0 : PLACE[b.status]);
  return (a, b) => {
    const [x, y] = [place(a), place(b)];
    if (x !== y) return x - y;
    if (a.paidAt && b.paidAt) return b.paidAt.getTime() - a.paidAt.getTime();
    return a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0;
  };
}

export const mayRemindAgain = (remindedOn: PlainDate | null, today: PlainDate): boolean =>
  remindedOn === null || daysBetween(remindedOn, today) >= REMIND_AGAIN_DAYS;
/** Does a reminder of our own go out today? `sent`: how many of them went out. */
export const remindNow = (late: number, sent: number): boolean => {
  const after = REMIND_LATE_DAYS[sent];
  return after !== undefined && late >= after;
};

export const stopsOrders = (late: number): boolean => late >= STOP_LATE_DAYS;

/** What is true about an invoice, for whoever owes it, for a roaster and for us. */
export type InvoiceNow<Moment = Date> =
  /** Its month is not over. */
  | { readonly is: "grows" }
  | { readonly is: "due" }
  /** `stopsOrders`: it is ours, and nothing new can be ordered until it is paid. */
  | { readonly is: "late"; readonly days: number; readonly stopsOrders: boolean }
  /** A bank transfer runs, or the business says that it has paid the roaster. */
  | { readonly is: "on_its_way" }
  | { readonly is: "paid"; readonly at: Moment; readonly with: "card" | "bank" | "outside" }
  /** Everything on it was taken off. */
  | { readonly is: "nothing_left" };

type Paid = Extract<InvoiceNow, { is: "paid" }>;
const STANDS = { open: "grows", due: "due", on_its_way: "on_its_way", void: "nothing_left" } as const;
export function invoiceNow(
  b: {
    readonly status: BillStatus;
    readonly dueOn: PlainDate;
    readonly paidAt: Date | null;
    readonly paidWith: Paid["with"] | null;
    /** null: ours. */
    readonly shopId: string | null;
  },
  today: PlainDate,
): InvoiceNow {
  const { status } = b;
  // The database keeps both with one that is paid (`paid_is_whole`).
  if (status === "paid") return { is: "paid", at: b.paidAt as Date, with: b.paidWith as Paid["with"] };
  const days = daysLate(b, today);
  if (days > 0) return { is: "late", days, stopsOrders: b.shopId === null && stopsOrders(days) };
  return { is: STANDS[status] };
}
/** Somebody still has to pay it, and has not begun to. */
export const isOwed = (now: InvoiceNow<unknown>): boolean => ["grows", "due", "late"].includes(now.is);

export interface PaymentRates {
  readonly card: { readonly rateBps: number; readonly fixed: Cents };
  readonly bank: { readonly rateBps: number; readonly most: Cents };
}
/** What the payment company takes from one bill, shared by its roasters after what each of them gets. */
export function billFees(paidWith: "card" | "bank", rates: PaymentRates, parts: readonly Cents[]): Cents[] {
  const total = cents(parts.reduce<number>((n, p) => n + p, 0));
  if (total === 0) return parts.map(() => cents(0));
  const fee =
    paidWith === "card"
      ? cents(applyRate(total, rates.card.rateBps) + rates.card.fixed)
      : cents(Math.min(applyRate(total, rates.bank.rateBps), rates.bank.most));
  return shareOut(fee, parts);
}

interface Money {
  readonly coffee: Cents;
  readonly tax: Cents;
  readonly fee: Cents;
}
/**
 * Something came off after its bill was paid, so it comes off the next one: as much of it as that one has room for. Its tax and our share go along, and
 * what is paid never goes below zero. null: nothing fits.
 */
export function whatFits(c: Money, room: Pick<Money, "coffee" | "tax">): Money | null {
  const most = room.coffee + room.tax;
  if (c.coffee <= room.coffee && c.coffee + c.tax <= most) return c;
  const share = (of: number, coffee: number): Cents => cents(Math.round((of * coffee) / c.coffee));
  const part = (coffee: number): Money => ({
    coffee: cents(coffee),
    // All of the bill. No cent of it stays because of rounding. Its tax is below zero after something taxed came off a bill without tax, and nobody
    // takes that from it.
    tax: coffee === room.coffee && room.tax >= 0 && c.tax >= room.tax ? room.tax : share(c.tax, coffee),
    fee: share(c.fee, coffee),
  });
  // Something of it stays. So its row has coffee, and not only tax.
  let coffee = Math.min(room.coffee, c.coffee - 1);
  while (coffee > 0 && coffee + part(coffee).tax > most)
    coffee = Math.min(coffee - 1, Math.ceil((most * c.coffee) / (c.coffee + c.tax)));
  return coffee > 0 ? part(coffee) : null;
}
