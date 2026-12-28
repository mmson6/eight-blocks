import type { AnswerOf, getShelf, ShelfBag } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { fadeAfter } from "../shop/words";

// What the shelf says about a bag (App 6.1 to 6.4, 6.14, 2.1, 2.6), from what the server worked out.

export type Shelf = AnswerOf<typeof getShelf>;
export type Next = NonNullable<Shelf["next"]>;

const days = (from: string, until: string): number => (Date.parse(until) - Date.parse(from)) / 86_400_000;
/** From here on it is time to think of the next bag. */
const SOON_DAYS = 3;

/** Where a bag is on its way from the roast to its end. */
export type Age = "frozen" | "rests" | "best_from_today" | "best" | "past";
export const ageOf = (b: Pick<ShelfBag, "state" | "best">, today: string): Age =>
  b.state === "frozen"
    ? "frozen"
    : today < b.best.from
      ? "rests"
      : today === b.best.from
        ? "best_from_today"
        : today <= b.best.until
          ? "best"
          : "past";

const AGES: Readonly<Record<Exclude<Age, "rests">, string>> = {
  frozen: "in the freezer",
  best_from_today: "best from today",
  best: "at its best",
  past: "past its best",
};
export const ageWords = (b: Pick<ShelfBag, "state" | "best">, today: string): string => {
  const age = ageOf(b, today);
  return age === "rests" ? `best from ${w.day(b.best.from, today)}` : AGES[age];
};
const dayWord = (b: Pick<ShelfBag, "daysOld">): string => (b.daysOld === 1 ? "day old" : "days old");
/** Below the large number: "days old, at its best" */
export const ageLine = (b: Pick<ShelfBag, "state" | "best" | "daysOld">, today: string): string =>
  `${dayWord(b)}, ${ageWords(b, today)}`;
/** "days old. At its best" */
export const ageSentence = (b: Pick<ShelfBag, "state" | "best" | "daysOld">, today: string): string =>
  `${dayWord(b)}. ${w.sentence(ageWords(b, today))}`;

/** "About 16 cups left" */
export const cupsWords = (b: Pick<ShelfBag, "cups" | "state">): string =>
  b.cups === 0
    ? "Should be empty by now"
    : `About ${w.count(b.cups, "cup")} ${b.state === "frozen" ? "frozen" : "left"}`;

/** In a list of several things: whatever matters most about it. */
export function shortWords(b: ShelfBag, today: string): string {
  const age = ageOf(b, today);
  if (age === "rests") return `Resting, best from ${w.day(b.best.from, today)}`;
  if (age === "past" && b.cups > 0) return "Use it for cold brew";
  if (b.runsOutOn && age !== "frozen") {
    const left = days(today, b.runsOutOn);
    if (left <= SOON_DAYS) return left < 1 ? "The last cups" : `About ${w.count(left, "day")} left`;
  }
  return cupsWords(b);
}

/** The bar below a bag, in days. */
export function barOf(b: Pick<ShelfBag, "best" | "daysOld">, today: string) {
  const rest = Math.max(0, b.daysOld + days(today, b.best.from));
  const best = Math.max(1, days(b.best.from, b.best.until));
  return { rest, best, fade: fadeAfter(best), at: b.daysOld };
}

/** "Your Pink Bourbon runs out Sunday." */
export const runsOutTitle = (n: Pick<Next, "name" | "on">, today: string): string =>
  `Your ${w.shortCoffee(n.name)} runs out ${w.when(n.on, today)}.`;
/** "About 3 days left" */
export const daysLeft = (n: Pick<Next, "on">, today: string): string => {
  const left = Math.max(0, days(today, n.on));
  return left === 0 ? "The last cups" : `About ${w.count(left, "day")} left`;
};
/** "Cedar & Sons roasts it tomorrow. Yours by Monday." */
export function nextRoastLine(n: Next, today: string): string {
  const shop = w.shortShop(n.coffee.shop.name);
  const it = n.same ? "it" : w.shortCoffee(n.coffee.name);
  if (!n.roast) {
    const until = n.openUntil ? ` It is there until ${w.time(n.openUntil, n.timeZone)}.` : "";
    return `${shop} has ${n.same ? "a fresh bag" : it} ready.${until}`;
  }
  return `${shop} roasts ${it} ${w.when(n.roast.on, today)}. Yours by ${w.when(n.comesOn, today)}.`;
}
/** "Order by 6:00 pm today." */
export const orderBy = (n: Next, today: string): string =>
  n.roast ? `Order by ${w.deadline(n.roast.orderBy, n.timeZone, today)}.` : "A fresh bag is ready.";

/** So far ahead nobody plans coffee. */
const PLAN_DAYS = 7;
const EVENING = /^([4-9]|1[01]):\d\d pm$/;
/** Nothing is urgent (App 2.6): until when it lasts, and until when to order without a gap. */
export function calmLine(n: Next, today: string): { readonly text: string; readonly canOrder: boolean } {
  const lasts = `Your ${w.shortCoffee(n.name)} lasts until about ${w.when(n.on, today)}.`;
  const by = n.roast ? w.dayAt(n.roast.orderBy, n.timeZone) : today;
  if (!n.roast || days(today, by) > PLAN_DAYS) return { text: lasts, canOrder: false };
  const when = `${w.when(by, today)}${by !== today && EVENING.test(w.time(n.roast.orderBy, n.timeZone)) ? " evening" : ""}`;
  const it = n.same ? "it" : w.shortCoffee(n.coffee.name);
  return {
    text: `${lasts} ${w.shortShop(n.coffee.shop.name)} roasts ${it} ${onDay(n.roast.on, today)}, so order by ${when} and you will not run out.`,
    canOrder: true,
  };
}
/** "on Tuesday", "tomorrow" */
export const onDay = (on: string, today: string): string => {
  const said = w.when(on, today);
  return said === "today" || said === "tomorrow" ? said : `on ${said}`;
};

/** "About $1.22 a cup" */
export const centsPerCup = (b: Pick<ShelfBag, "last" | "full">): number | null =>
  b.last && b.full > 0 ? Math.round((b.last.cents * b.last.quantity) / b.full) : null;
