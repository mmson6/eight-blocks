import type { AnswerOf, getShopProblem, ShopProblem } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

export type ProblemAnswer = AnswerOf<typeof getShopProblem>;

export const kindWords = (kind: string): string =>
  w.PROBLEMS_AT_SHOP[kind] ?? (kind === "other" ? "Something else" : w.problem(kind));

export const PLACE_WORDS = {
  eightblocks: "Eight Blocks",
  counter: "Counter",
  website: "Your website",
  wholesale: "Wholesale",
} as const;

export function decidedWords(p: ShopProblem): string {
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
        {
          new_bag: "New bag sent",
          refund: "Refunded",
          money_back: "Money back",
          sorry: "Said sorry",
        }[p.solvedWith ?? ""] ?? "Solved";
      return p.onUs ? `${how}, we paid` : how;
    }
  }
}

/** What helps against the kind that comes back most often. */
export const ADVICE: Readonly<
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
export function mostOf(problems: readonly { readonly kind: string }[]): {
  readonly kind: string;
  readonly count: number;
} | null {
  const counts = new Map<string, number>();
  for (const p of problems) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  if (!top || top[1] < 2 || top[1] / problems.length < 0.4) return null;
  return { kind: top[0], count: top[1] };
}

/** "Half of your problems", "Four of eight" */
export const shareWords = (count: number, all: number): string =>
  count === all
    ? all === 2
      ? "Both"
      : `All ${w.numberWord(all)}`
    : `${w.sentence(w.numberWord(count))} of ${w.numberWord(all)}`;
