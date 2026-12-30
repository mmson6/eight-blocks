// Whether another price is worth it, from what a bag leaves before and after. Plain sums, so a page can say it while somebody taps.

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

export const saysWorth = (w: Worth): string =>
  w.is === "nothing"
    ? "At this price a bag leaves you nothing."
    : w.is === "dearer"
      ? `If fewer than 1 in ${w.people} people stay away, the higher price is worth it.`
      : w.bags === 1
        ? "The lower price is worth it if you sell twice as many bags."
        : `The lower price is worth it if you sell one more bag for every ${w.bags} that you sell now.`;
