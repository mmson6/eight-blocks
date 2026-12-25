import type { Cents } from "../shared/money";
import { daysBetween, type PlainDate, weekday } from "../shared/plain-date";
import type { CashPlan } from "./cash";
import type { GreenPlan } from "./green";

// A title is the answer, so a bad week and an empty one need a title too. All pages and the emails about
// them take it from here (docs/NUMBERS.md, section 7). Never praise, never blame, never red.

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const usd = (amount: number): string => `$${Math.abs(Math.round(amount / 100)).toLocaleString("en-US")}`;
const shortDay = (day: PlainDate): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}`;
/** "on Tuesday" inside a week, "on Jul 20" later. */
const when = (day: PlainDate, today: PlainDate): string => {
  const days = daysBetween(today, day);
  return days >= 0 && days <= 7 ? (DAYS[weekday(day)] as string) : shortDay(day);
};
/** Under ten dollars a week came out even: the numbers are not better than that. */
const EVEN = 1000;

/** Web 15.1, 18.5, 18.11, and the subject of the email 5.59. */
export function weekTitle(kept: Cents, complete = true): string {
  if (!complete)
    return kept > 0 ? `You kept at least ${usd(kept)} last week` : "Last week is not complete yet";
  if (Math.abs(kept) < EVEN) return "Last week came out even";
  return kept > 0 ? `You kept ${usd(kept)} last week` : `Last week cost you ${usd(kept)}`;
}

/** Web 15.2 and the email 5.62. */
export function monthTitle(month: string, kept: Cents): string {
  if (Math.abs(kept) < EVEN) return `${month} came out even`;
  return kept > 0 ? `${month} left you ${usd(kept)}` : `${month} cost you ${usd(kept)}`;
}

/** Web 15.3. `before` is null in the first year. Under 3% nothing changed. */
export function salesTitle(now: Cents, before: Cents | null): string {
  if (before === null || before <= 0) return "What you sold, week by week";
  const percent = Math.round((now / before - 1) * 100);
  if (Math.abs(percent) < 3) return "Sales are where they were a year ago";
  return `Sales are ${percent > 0 ? "up" : "down"} ${Math.abs(percent)}% on a year ago`;
}

/** Web 15.10. Both are for a week. */
export function goalTitle(average: Cents, goal: Cents): string {
  return average >= goal ? `You are there: ${usd(average)} a week` : `${usd(goal - average)} a week to go`;
}

/** Web 16.11. */
export function cashTitle(plan: CashPlan): string {
  if (plan.lowest.balance < 0) {
    return `On ${shortDay(plan.lowest.on)} you are ${usd(plan.lowest.balance)} short`;
  }
  return plan.underFloorOn === null
    ? "Enough on every day"
    : `Enough, but ${shortDay(plan.lowest.on)} is tight`;
}

/** Web 16.4. The coffee that cannot wait gives the title. */
export function greenTitle(
  coffees: readonly { readonly name: string; readonly plan: GreenPlan }[],
  today: PlainDate,
): string {
  const late = coffees.find((c) => c.plan.state === "late");
  if (late) return `${late.name} runs out before a new bag can be here`;
  const next = coffees
    .filter((c): c is typeof c & { plan: { orderBy: PlainDate } } => c.plan.orderBy !== null)
    .sort((a, b) => (a.plan.orderBy < b.plan.orderBy ? -1 : 1))[0];
  if (!next) return "Nothing to order";
  const days = daysBetween(today, next.plan.orderBy);
  if (days <= 0) return `Order ${next.name} today`;
  return days <= 7
    ? `Order ${next.name} by ${when(next.plan.orderBy, today)}`
    : `Nothing to order before ${shortDay(next.plan.orderBy)}`;
}

/** Web 17.5. A return has to be filed also when there is nothing to pay. */
export function taxTitle(toPay: Cents, due: PlainDate, today: PlainDate, filed: boolean): string {
  if (filed) return `${usd(toPay)}, filed`;
  const days = daysBetween(today, due);
  const what = toPay > 0 ? usd(toPay) : "Nothing to pay, but the form is";
  if (days < 0) return `${toPay > 0 ? `${what} was` : "The form was"} due on ${shortDay(due)}. File it today`;
  return `${what}${toPay > 0 ? "," : ""} due ${days === 0 ? "today" : `on ${when(due, today)}`}`;
}

/** Web 17.7. After a week that cost money there is nothing to put aside. */
export function putAsideTitle(amount: Cents): string {
  return amount > 0 ? `Put ${usd(amount)} aside this week` : "Nothing to put aside this week";
}

/** Web 15.5. */
export function bagsForShopTitle(needed: number, sold: number): string {
  return sold >= needed
    ? `${needed} bags a week pay for the shop`
    : `The shop needs ${needed} bags a week, and you sell about ${Math.round(sold)}`;
}
