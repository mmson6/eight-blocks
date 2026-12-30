import * as w from "@eightblocks/words";

/** "132", "132 lb" or "60 kg", in pounds. null: it is no weight. */
export const pounds = (text: string): number | null => {
  const m = /^\s*(\d{1,5}(?:\.\d{1,2})?)\s*(kg|lbs?|pounds?)?\s*$/i.exec(text);
  if (!m?.[1]) return null;
  const n = Number(m[1]) * (m[2]?.toLowerCase() === "kg" ? 2.204_62 : 1);
  return n > 0 ? Math.round(n * 100) / 100 : null;
};

/** What cannot be right is asked about once more before it is saved (rule 26). null: nothing is odd about it. */
export function oddDelivery(o: {
  /** What each pound costs now, and what it cost the last time. In cents. */
  readonly aPound: number | null;
  readonly before: number | null;
  /** Somebody has written down the same coffee today already. */
  readonly today: { readonly pounds: number; readonly by: string | null } | null;
}): string | null {
  if (o.today)
    return `${w.count(o.today.pounds, "pound")} of it came in today already${o.today.by ? `, says ${o.today.by}` : ""}. Is this another delivery?`;
  if (!o.aPound || !o.before) return null;
  if (o.aPound >= o.before * 2)
    return `The last time it was ${w.usd(o.before)} a pound, and now it is ${w.usd(o.aPound)}. Is that right?`;
  if (o.aPound * 2 <= o.before)
    return `The last time it was ${w.usd(o.before)} a pound, and now only ${w.usd(o.aPound)}. Is that right?`;
  return null;
}
