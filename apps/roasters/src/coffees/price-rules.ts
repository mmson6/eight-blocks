import * as w from "@eightblocks/words";

// Whether another price is worth it, from what a bag leaves before and after. Plain sums, so a page can say it while somebody taps.

/**
 * More than a quarter up or down is often a slip of the finger, and the next customer would pay it a minute later. So it is asked about once more.
 * null: it is a small step, or the first price.
 */
export const oddPrice = (was: number | null, cents: number): string | null =>
  was === null || Math.abs(cents - was) * 4 <= was
    ? null
    : `That is ${w.usd(Math.abs(cents - was))} ${cents > was ? "more" : "less"} than now. Is it right?`;

export type Worth =
  /** Dearer: of `people` one may stay away. */
  | { readonly is: "dearer"; readonly people: number }
  /** Cheaper: for each `bags` that are sold now, one more has to be. */
  | { readonly is: "cheaper"; readonly bags: number }
  /** A bag leaves nothing any more. */
  | { readonly is: "nothing" };

export function worthOf(before: number, after: number): Worth | null {
  if (after <= 0) return { is: "nothing" };
  if (before <= 0 || before === after) return null;
  return after > before
    ? { is: "dearer", people: Math.ceil(after / (after - before)) }
    : { is: "cheaper", bags: Math.max(1, Math.floor(after / (before - after))) };
}

export const saysWorth = (x: Worth): string =>
  x.is === "nothing"
    ? "At this price a bag leaves you nothing."
    : x.is === "dearer"
      ? `If fewer than 1 in ${x.people} people stay away, the higher price is worth it.`
      : x.bags === 1
        ? "The lower price is worth it if you sell twice as many bags."
        : `The lower price is worth it if you sell one more bag for every ${x.bags} that you sell now.`;
