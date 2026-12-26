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

/** We remind by ourselves three days after the due day, and once more a week later. */
export const REMIND_LATE_DAYS = [3, 10] as const;
/** The roaster can send one more itself, but not every day. */
export const REMIND_AGAIN_DAYS = 3;
export const mayRemindAgain = (remindedOn: PlainDate | null, today: PlainDate): boolean =>
  remindedOn === null || daysBetween(remindedOn, today) >= REMIND_AGAIN_DAYS;
/** Does a reminder of our own go out today? `sent`: how many of them went out. */
export const remindNow = (late: number, sent: number): boolean => {
  const after = REMIND_LATE_DAYS[sent];
  return after !== undefined && late >= after;
};

/** A bill of ours that is so late: nothing new can be ordered until it is paid, and one of us calls. */
export const STOP_LATE_DAYS = 14;
export const stopsOrders = (late: number): boolean => late >= STOP_LATE_DAYS;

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
