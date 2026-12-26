// "What I have tried" (Web 12.8): what somebody thinks of a coffee, from everything we know.

export interface HadCoffeeOf {
  /** Their newest answer to "Would you buy it again?". */
  readonly said: boolean | null;
  /** The money for a bag went back because they did not like it. */
  readonly tasteRefund: boolean;
  /** On so many different days they bought it. */
  readonly times: number;
}
export type OpinionFrom = "said" | "taste_refund" | "came_back";
/** Null: they have not said anything, and nothing they did says it for them. */
export interface Opinion {
  readonly again: boolean;
  readonly from: OpinionFrom;
}

/** What they say counts. Without a word, a refund for the taste is a no, and whoever bought it twice has answered, too. */
export function opinionOf(h: HadCoffeeOf): Opinion | null {
  if (h.said !== null) return { again: h.said, from: "said" };
  if (h.tasteRefund) return { again: false, from: "taste_refund" };
  return h.times > 1 ? { again: true, from: "came_back" } : null;
}
