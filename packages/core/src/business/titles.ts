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
  // A week from today has today's name.
  return days >= 0 && days < 7 ? (DAYS[weekday(day)] as string) : shortDay(day);
};
/** Under ten dollars a week came out even: the numbers are not better than that. */
const EVEN = 1000;

/** Web 15.1, 18.5, 18.11, and the subject of the email 5.59. `isLast`: an older week says it without "last week". */
export function weekTitle(
  kept: Cents,
  {
    complete = true,
    about = false,
    isLast = true,
  }: { complete?: boolean; about?: boolean; isLast?: boolean } = {},
): string {
  const [when, subject] = isLast ? [" last week", "Last week"] : ["", "This week"];
  if (!complete) return kept > 0 ? `You kept at least ${usd(kept)}${when}` : `${subject} is not complete yet`;
  if (Math.abs(kept) < EVEN) return `${subject} came out even`;
  return kept > 0
    ? `You kept ${about ? "about " : ""}${usd(kept)}${when}`
    : `${subject} cost you ${about ? "about " : ""}${usd(kept)}`;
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
export function putAsideTitle(amount: Cents, isMoved = false): string {
  if (amount <= 0) return "Nothing to put aside this week";
  return isMoved ? `${usd(amount)} is put aside for this week` : `Put ${usd(amount)} aside this week`;
}

/** Web 15.5. */
export function bagsForShopTitle(needed: number, sold: number): string {
  return sold >= needed
    ? `${needed} bags a week pay for the shop`
    : `The shop needs ${needed} bags a week, and you sell about ${Math.round(sold)}`;
}

/** A share that people say in words. */
function partOf(share: number): string {
  const parts = [
    [1, "All of those"],
    [0.9, "Nine of ten"],
    [0.8, "Four of five"],
    [0.75, "Three of four"],
    [0.667, "Two of three"],
    [0.6, "Three of five"],
    [0.5, "Half of those"],
    [0.4, "Two of five"],
    [0.333, "One of three"],
    [0.25, "One of four"],
    [0.2, "One of five"],
    [0.1, "One of ten"],
    [0.05, "One of twenty"],
    [0, "Hardly any of those"],
  ] as const;
  return parts.reduce((a, b) => (Math.abs(b[0] - share) < Math.abs(a[0] - share) ? b : a))[1];
}
/** Web 15.7. The group that comes back most gives the title. */
export function peopleTitle(
  curves: readonly {
    readonly by: "card" | "website" | "hereabouts";
    readonly points: readonly (number | null)[];
  }[],
): string {
  const last = curves.flatMap((c) => {
    const known = c.points.filter((p): p is number => p !== null);
    const share = known.at(-1);
    return share === undefined ? [] : [{ by: c.by, share: share / 100 }];
  });
  if (last.length === 0) return "Who comes back";
  const best = last.reduce((a, b) => (b.share > a.share ? b : a));
  const who = {
    card: "who scan your card",
    website: "who find your website",
    hereabouts: "who come from Hereabouts",
  }[best.by];
  return `${partOf(best.share)} ${who} come back`;
}

/** Web 15.5. `left`: what a small bag of each coffee leaves. */
export function bagTitle(left: readonly Cents[]): string {
  if (left.length === 0) return "What each bag leaves";
  const [low, high] = [Math.floor(Math.min(...left) / 100), Math.ceil(Math.max(...left) / 100)];
  const say = (n: number) => (n < 0 ? `−$${-n}` : `$${n}`);
  return low === high ? `Each bag leaves you ${say(low)}` : `Each bag leaves you ${say(low)} to ${say(high)}`;
}

/** Web 16.2. */
export const expectTitle = (bags: number): string => `Expect about ${bags} bags next week`;

/** Web 16.1: what cannot wait, and how the bank looks. */
export function aheadTitle(
  byDay: { readonly count: number; readonly on: PlainDate } | null,
  tight: number,
  today: PlainDate,
): string {
  const words = ["No", "One", "Two", "Three", "Four"];
  const days = tight === 0 ? "" : tight === 1 ? "one tight day" : `${tight} tight weeks`;
  if (!byDay)
    return days ? `${days.charAt(0).toUpperCase()}${days.slice(1)} ahead` : "Nothing that cannot wait";
  const things = `${words[byDay.count] ?? byDay.count} ${byDay.count === 1 ? "thing" : "things"} by ${when(byDay.on, today)}`;
  return days ? `${things}, ${days}` : things;
}

/** Web 16.13. */
export function seasonTitle(
  months: readonly { readonly month: string; readonly bags: number }[],
  average: number,
): string {
  const best = months.reduce((a, m) => (m.bags > a.bags ? m : a));
  const more = average > 0 ? best.bags / average - 1 : 0;
  const name = LONG_MONTHS[Number(best.month.slice(5, 7)) - 1] ?? "";
  const how =
    more >= 0.9
      ? "about twice as much"
      : more >= 0.5
        ? "over half as much again"
        : more >= 0.33
          ? "over a third more"
          : more >= 0.25
            ? "a quarter more"
            : more >= 0.18
              ? "a fifth more"
              : `${Math.round(more * 100)}% more`;
  return more < 0.05 ? "Every month sells about the same" : `${name} sells ${how}`;
}
const LONG_MONTHS =
  "January February March April May June July August September October November December".split(" ");
