import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";

// The coffee at home (App 2.1, 6.1, 6.3, 6.14). Nobody types in what they drink, so we work it out: what is
// in a bag, how fast this person drinks, and which bag goes first. A tap on + or − is always right.

/** 12 oz (340 g) make about 18 cups and 2 lb (907 g) about 48. The coffee page says the same (Web 1.13). */
const GRAMS_PER_CUP = 18.9;
const CUPS_IN_12_OZ = 18;
/** Without an answer (App 1.10) and without a history, one 12 oz bag lasts two weeks. */
const USUAL_DAYS_PER_BAG = 14;
/** What the roastery did not say: a bag is past its best four weeks after its roast. */
const BEST_UNTIL_DAY = 28;
/** "About 3 days left". */
export const SAY_IT_DAYS_BEFORE = 3;
/** A roast is still in time when it arrives at most this long after the last cup. */
export const DAYS_WITHOUT_COFFEE = 2;

export const cupsIn = (grams: number): number => Math.round(grams / GRAMS_PER_CUP);

/** Pass only open bags. Frozen, finished and given-away ones are not coffee for tomorrow. */
export interface BagAtHome {
  readonly id: string;
  readonly roastedOn: PlainDate;
  readonly cupsLeft: number;
  readonly bestUntilDay?: number;
}

/**
 * How many days one 12 oz bag lasts this person (App 8.8). First it is their own answer. From three
 * deliveries over three weeks on it is what really happened: what had come into the house before the
 * newest delivery was drunk until the newest came. Leave out bags that were frozen or given away.
 */
export function daysPerBag(
  answer: number | null,
  arrivals: readonly { readonly on: PlainDate; readonly cups: number }[],
): number {
  const sorted = [...arrivals].sort((a, b) => (a.on < b.on ? -1 : 1));
  const first = sorted[0];
  const newest = sorted.at(-1);
  if (first && newest && sorted.length >= 3) {
    const days = daysBetween(first.on, newest.on);
    const drunk = sorted.filter((a) => a.on < newest.on).reduce((sum, a) => sum + a.cups, 0);
    if (days >= 21) return Math.min(120, Math.max(1, Math.round((days * CUPS_IN_12_OZ) / drunk)));
  }
  return answer ?? USUAL_DAYS_PER_BAG;
}

/** The oldest roast goes first, and of two from the same day the one that is open. A bag past its best waits for cold brew and does not count. */
function inTurn(bags: readonly BagAtHome[], today: PlainDate): BagAtHome[] {
  return bags
    .filter((b) => b.cupsLeft > 0 && daysBetween(b.roastedOn, today) <= (b.bestUntilDay ?? BEST_UNTIL_DAY))
    .sort((a, b) =>
      a.roastedOn === b.roastedOn ? a.cupsLeft - b.cupsLeft : a.roastedOn < b.roastedOn ? -1 : 1,
    );
}

/** The day each bag is empty (`shelf_bag.runs_out_on`), and the day there is no coffee at home. */
export function whenGone(
  bags: readonly BagAtHome[],
  perBag: number,
  today: PlainDate,
): { readonly runsOutOn: ReadonlyMap<string, PlainDate>; readonly allGoneOn: PlainDate | null } {
  const runsOutOn = new Map<string, PlainDate>();
  let cups = 0;
  let allGoneOn: PlainDate | null = null;
  for (const bag of inTurn(bags, today)) {
    cups += bag.cupsLeft;
    allGoneOn = addDays(today, Math.round((cups * perBag) / CUPS_IN_12_OZ));
    runsOutOn.set(bag.id, allGoneOn);
  }
  return { runsOutOn, allGoneOn };
}

/** Every night a day's cups come off. Cups made with the brew timer came off their own bag already. */
export function afterADay(
  bags: readonly BagAtHome[],
  perBag: number,
  today: PlainDate,
  cupsWithTimer = 0,
): BagAtHome[] {
  let toDrink = Math.max(0, CUPS_IN_12_OZ / perBag - cupsWithTimer);
  const left = new Map<string, number>();
  for (const bag of inTurn(bags, today)) {
    const cups = Math.min(bag.cupsLeft, toDrink);
    toDrink -= cups;
    left.set(bag.id, Math.round((bag.cupsLeft - cups) * 10) / 10);
  }
  return bags.map((bag) => ({ ...bag, cupsLeft: left.get(bag.id) ?? bag.cupsLeft }));
}

/** We look back so far. What came earlier is drunk, or it is past its best. */
export const LOOK_BACK_DAYS = 90;

/**
 * What is left of the bags somebody has: every day since the first one a day's cups come off the oldest roast that was in the
 * house by then. `since` and `cupsLeft` are the day it came and all of it, or the last day somebody counted and what they said
 * (`shelfNow`). `brewed`: cups that were made with the timer on a day. They came off their own bag already.
 */
export function leftAtHome(
  bags: readonly (BagAtHome & { readonly since: PlainDate })[],
  perBag: number,
  today: PlainDate,
  brewed: ReadonlyMap<PlainDate, number> = new Map(),
): BagAtHome[] {
  const first = bags.map((b) => b.since).sort()[0];
  if (!first) return [];
  let left = new Map(bags.map((b) => [b.id, b.cupsLeft] as const));
  for (let day = first; day < today; day = addDays(day, 1)) {
    const here = bags.filter((b) => b.since <= day);
    const evening = afterADay(
      here.map((b) => ({ ...b, cupsLeft: left.get(b.id) ?? 0 })),
      perBag,
      day,
      brewed.get(day),
    );
    left = new Map([...left, ...evening.map((b) => [b.id, b.cupsLeft] as const)]);
  }
  return bags
    .filter((b) => b.since <= today)
    .map(({ since: _, ...b }) => ({ ...b, cupsLeft: left.get(b.id) ?? 0 }));
}

/**
 * "Runs out in about 3 days" helps only if there is still time to do something about it: nothing else at
 * home, nothing on its way, and a roast from a roaster they know that arrives soon after the last cup.
 */
export function sayItRunsOut(o: {
  readonly today: PlainDate;
  readonly allGoneOn: PlainDate | null;
  readonly onItsWay: boolean;
  readonly nextArrival: PlainDate | null;
}): boolean {
  if (o.allGoneOn === null || o.nextArrival === null || o.onItsWay) return false;
  const left = daysBetween(o.today, o.allGoneOn);
  return (
    left >= 0 && left <= SAY_IT_DAYS_BEFORE && daysBetween(o.allGoneOn, o.nextArrival) <= DAYS_WITHOUT_COFFEE
  );
}
