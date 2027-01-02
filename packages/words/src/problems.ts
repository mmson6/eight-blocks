import type { Given, ReportAtShop } from "@eightblocks/core/live";
import { goesOn, numberWord, sentence } from "./base";
import { PROBLEMS_AT_SHOP, problem } from "./orders";
import { type Says, say } from "./says";

// Problems as a shop reads them (Web 14, roasters 7): on the website, in the app, and in notices.

export const problemKind = (kind: string): string =>
  PROBLEMS_AT_SHOP[kind] ?? (kind === "other" ? "Something else" : problem(kind));

export const PROBLEM_PLACES = {
  eightblocks: "Eight Blocks",
  counter: "Counter",
  website: "Your website",
  wholesale: "Wholesale",
} as const;

/** What a shop did about one of its own. */
export const PROBLEM_SOLVED = {
  new_bag: "New bag",
  money_back: "Money back",
  sorry: "Said sorry",
} as const;
/** What can go wrong at their own counter. "Late" is only for what they ship themselves. */
export const OWN_PROBLEMS = [
  "wrong_grind",
  "wrong_coffee",
  "torn_bag",
  "burnt_or_stale",
  "late",
  "other",
] as const;
export const ownProblemKind = (kind: string): string => (kind === "late" ? "Late" : problemKind(kind));

const WE_LOOK = () => "We look at it, and you have nothing to do now";
const HAS_ANSWER = () => "The customer has an answer already";
const AT_SHOP: Says<ReportAtShop<string>, [], string> = {
  asks_shop: () => "This waits for your answer",
  with_us: WE_LOOK,
  we_call: WE_LOOK,
  they_choose: () => "The customer chooses how it goes on",
  solved: HAS_ANSWER,
  disagreed: HAS_ANSWER,
  settled: HAS_ANSWER,
  nothing: () => "Nothing to pay",
};
/** Where a problem stands, on the page of its order. */
export const problemAtShop = (now: ReportAtShop<string>): string => say(AT_SHOP, now);

/** The door was closed, or nothing was ready. */
export const THEY_CHOOSE =
  "A box or the money comes out of your next payout. If they come again, it costs you nothing.";

export interface ShownProblem {
  readonly state: ReportAtShop<string>;
  /** What the shop did about one of its own. */
  readonly solvedWith: string | null;
  readonly onUs: boolean;
}
const GIVEN = { new_bag: "New bag sent", refund: "Refunded", nothing: "Solved" } as const;
const OWN_GIVEN: Readonly<Record<string, string>> = {
  new_bag: GIVEN.new_bag,
  money_back: PROBLEM_SOLVED.money_back,
  sorry: PROBLEM_SOLVED.sorry,
};
const solved = ({ given }: { readonly given: Given }, p: ShownProblem): string => {
  const how = OWN_GIVEN[p.solvedWith ?? ""] ?? GIVEN[given];
  return p.onUs && given !== "nothing" ? `${how}, we paid` : how;
};
const DECIDED: Says<ReportAtShop<string>, [ShownProblem], string> = {
  asks_shop: () => "Waits for your answer",
  with_us: () => "We look at it",
  we_call: () => "We look at it",
  they_choose: () => "The customer chooses",
  solved,
  disagreed: () => "You disagreed, we look again",
  settled: solved,
  nothing: () => "Nothing to pay",
};
export const problemDecided = (p: ShownProblem): string => say(DECIDED, p.state, p);

export const WHOSE_MISTAKE = {
  roastery: "Your mistake",
  platform: "Nobody at your shop did anything wrong. We pay",
  carrier: "The mail did it. We pay, and ask USPS for the money",
  customer: "The address was wrong",
  nobody: "Nothing to pay",
} as const;

/** What helps against the kind that comes back most often. `to`: the page of the shop where it is changed. */
export const PROBLEM_ADVICE: Readonly<
  Record<string, { readonly text: string; readonly button: string; readonly to: string }>
> = {
  wrong_grind: {
    text: "Print the grind on the sticker, so the packer and the customer both see it.",
    button: "Stickers",
    to: "stickers",
  },
  wrong_coffee: {
    text: "Put the sticker on the empty bag before you fill it. Then the bag says what goes in.",
    button: "Stickers",
    to: "stickers",
  },
  missing_bag: {
    text: "Pack from the printed list, and tick each line.",
    button: "Roast plan",
    to: "roasts",
  },
  too_little: {
    text: "Weigh each bag after you close it, not before.",
    button: "Roast plan",
    to: "roasts",
  },
  torn_bag: {
    text: "Press the seam once more, and put two bags into one box with paper between them.",
    button: "Labels",
    to: "labels",
  },
  burnt_or_stale: {
    text: "Weigh each batch. One that loses too much shows the same hour.",
    button: "Roast log",
    to: "roasts/log",
  },
  old_date: {
    text: "Bags from the shelf need their true roast date here.",
    button: "Coffees",
    to: "coffees",
  },
  shop_closed: {
    text: "Your pickup hours here say that you are open. Are they still right?",
    button: "Pickup and shipping",
    to: "pickup",
  },
  not_ready: {
    text: "Give yourself more time: let pickup start later on the day after the roast.",
    button: "Roast days",
    to: "days",
  },
  given_to_someone_else: {
    text: "Ask for the pickup code every time. It takes two seconds.",
    button: "Pickup and shipping",
    to: "pickup",
  },
  not_found: {
    text: "Sort the pickup shelf by first name, and put the sticker to the front.",
    button: "Stickers",
    to: "stickers",
  },
};

/** The kind most reports are about, if one stands out. */
export function mostProblems(problems: readonly { readonly kind: string }[]): {
  readonly kind: string;
  readonly count: number;
} | null {
  const counts = new Map<string, number>();
  for (const p of problems) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  if (!top || top[1] < 2 || top[1] / problems.length < 0.4) return null;
  return { kind: top[0], count: top[1] };
}

/** "Both", "All three", "Four of eight" */
export const shareOf = (count: number, all: number): string =>
  count === all
    ? all === 2
      ? "Both"
      : `All ${numberWord(all)}`
    : `${sentence(numberWord(count))} of ${numberWord(all)}`;

/** "Half of your problems: wrong grind" */
export function patternTitle(kinds: readonly { readonly kind: string; readonly count: number }[]): string {
  const all = kinds.reduce((n, k) => n + k.count, 0);
  const [top] = kinds;
  if (!top || all < 2) return "What the pattern says";
  const share = top.count / all;
  if (share < 0.4) return "No kind of problem stands out";
  return `${share >= 0.6 ? "Most" : share >= 0.45 ? "Half" : "Many"} of your problems: ${goesOn(problemKind(top.kind))}`;
}
/** Too few orders say nothing in a hundred. */
export const ENOUGH_FOR_A_SHARE = 30;
