import { goesOn, numberWord, sentence } from "./base";
import { PROBLEMS_AT_SHOP, problem } from "./orders";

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

export interface ShownProblem {
  readonly status: "waits_for_shop" | "waits_for_us" | "solved" | "disagreed" | "nothing";
  readonly solvedWith: string | null;
  readonly onUs: boolean;
}
export function problemDecided(p: ShownProblem): string {
  switch (p.status) {
    case "waits_for_shop":
      return "Waits for your answer";
    case "waits_for_us":
      return "We look at it";
    case "disagreed":
      return "You disagreed, we look again";
    case "nothing":
      return "Nothing to pay";
    default: {
      const how =
        { new_bag: "New bag sent", refund: "Refunded", money_back: "Money back", sorry: "Said sorry" }[
          p.solvedWith ?? ""
        ] ?? "Solved";
      return p.onUs ? `${how}, we paid` : how;
    }
  }
}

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
