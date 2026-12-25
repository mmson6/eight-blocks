import { type Cents, cents } from "../shared/money";
import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";

export interface CashItem {
  readonly on: PlainDate;
  /** Positive comes in, negative goes out. */
  readonly cents: Cents;
  readonly label: string;
  /** False for money we only expect, such as next week's counter sales. */
  readonly sure: boolean;
}

export interface CashPlan {
  readonly days: readonly { readonly on: PlainDate; readonly balance: Cents }[];
  readonly lowest: { readonly on: PlainDate; readonly balance: Cents };
  /** First day under the amount the owner wants to keep, or null. */
  readonly underFloorOn: PlainDate | null;
  readonly end: Cents;
}

/** Will the money be enough on every day, not only at the end of the month? `start` is this morning. */
export function cashPlan(
  start: { readonly on: PlainDate; readonly balance: Cents },
  items: readonly CashItem[],
  until: PlainDate,
  floor: Cents,
): CashPlan {
  const length = daysBetween(start.on, until);
  if (length < 1) throw new RangeError("The plan must end after it starts");
  const days: { on: PlainDate; balance: Cents }[] = [];
  let balance = start.balance as number;
  // The balance is typed in the morning, so what is due today still goes out today.
  for (let i = 0; i <= length; i++) {
    const on = addDays(start.on, i);
    for (const item of items) if (item.on === on) balance += item.cents;
    days.push({ on, balance: cents(balance) });
  }
  const lowest = days.reduce((low, d) => (d.balance < low.balance ? d : low));
  return {
    days,
    lowest,
    underFloorOn: days.find((d) => d.balance < floor)?.on ?? null,
    end: cents(balance),
  };
}
