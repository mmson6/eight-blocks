import { addDays, mondayOf, type PlainDate } from "../shared/plain-date";

// The numbers that say whether Hereabouts works (Web 10.29; docs/PRODUCT.md, "The numbers of our own"). Everything here is counted
// from orders that went through us. What an owner's books say stays closed to us.

/** So many whole weeks stand on the page. */
export const WEEKS_SHOWN = 8;
/** With fewer of whatever is counted a share says nothing. */
export const SAYS_SOMETHING_FROM = 20;

/** `look`: between good and a warning. `too_few`: nobody can say anything yet. */
export type Verdict = "good" | "look" | "worry" | "too_few";

/**
 * Each share with its two marks, in parts of ten thousand. If `good` is the higher one, more is better.
 *
 * `again`: people whose first order was two to four months ago, and who ordered once more within sixty days.
 * `nearby_pickup`: orders of people near the shop that were picked up and not shipped.
 * `on_time`: ready, or with the mail, when the page had said so.
 * `stops`: regular orders that ran a month ago and have stopped since.
 * `largest_shop`: the part of all orders that one shop has.
 */
export const MARKS = {
  again: { good: 3000, worry: 2000 },
  nearby_pickup: { good: 5000, worry: 2500 },
  on_time: { good: 9500, worry: 9000 },
  stops: { good: 700, worry: 1000 },
  largest_shop: { good: 4000, worry: 5000 },
} as const;
export type OurShare = keyof typeof MARKS;
export const OUR_SHARES = Object.keys(MARKS) as OurShare[];

/** What `again`, `on_time`, `stops` and `largest_shop` look back to. */
export const AGAIN_WITHIN_DAYS = 60;
export const AGAIN_LOOKS_BACK_DAYS = 120;
export const LAST_DAYS = 30;
export const LARGEST_OVER_DAYS = 90;
/** Whoever lives closer than this could have walked or driven there. */
export const NEAR_MILES = 5;

/** What a new customer may cost: what was paid for ads, divided by how many came. */
export const NEW_CUSTOMER_COST = { good: 2500, worry: 5000 } as const;

export interface CountedShare {
  readonly part: number;
  readonly of: number;
  readonly bps: number | null;
  readonly verdict: Verdict;
}
export function shareSays(what: OurShare, part: number, of: number): CountedShare {
  if (of === 0) return { part, of, bps: null, verdict: "too_few" };
  const bps = Math.round((part / of) * 10_000);
  if (of < SAYS_SOMETHING_FROM) return { part, of, bps, verdict: "too_few" };
  const { good, worry } = MARKS[what];
  const moreIsBetter = good > worry;
  if (moreIsBetter ? bps >= good : bps <= good) return { part, of, bps, verdict: "good" };
  return { part, of, bps, verdict: (moreIsBetter ? bps < worry : bps > worry) ? "worry" : "look" };
}

/** Whole weeks from Monday to Sunday before the one that runs, the oldest first. */
export const wholeWeeks = (
  today: PlainDate,
  count = WEEKS_SHOWN,
): { readonly from: PlainDate; readonly until: PlainDate }[] =>
  Array.from({ length: count }, (_, i) => {
    const from = addDays(mondayOf(today), -7 * (count - i));
    return { from, until: addDays(from, 6) };
  });

/**
 * Orders per week, the oldest first. Good: more than the week before. A warning: for three weeks not one was better than the week
 * before them.
 */
export function ordersSay(weeks: readonly number[]): Verdict {
  const [before, ...last] = weeks.slice(-4);
  if (before === undefined || last.length < 3) return "too_few";
  if (before + last.reduce((n, x) => n + x, 0) < SAYS_SOMETHING_FROM) return "too_few";
  if (Math.max(...last) <= before) return "worry";
  const [, second = 0, newest = 0] = last;
  return newest > second ? "good" : "look";
}
