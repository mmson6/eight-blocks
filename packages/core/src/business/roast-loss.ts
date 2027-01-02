export interface Batch {
  readonly greenLb: number;
  readonly roastedLb: number;
}

/** What a roast usually loses, until the shop has weighed its own batches (docs/NUMBERS.md, "Loss"). */
export const LOSS_OF_LEVEL_BPS = { light: 1200, medium: 1500, dark: 2000 } as const;

/** Weight lost in one batch, in basis points. 1520 = 15.2%. */
export function lossOf(batch: Batch): number {
  if (batch.greenLb <= 0 || batch.roastedLb < 0 || batch.roastedLb > batch.greenLb) {
    throw new RangeError("Roasted weight must be between zero and the green weight");
  }
  return Math.round((1 - batch.roastedLb / batch.greenLb) * 10_000);
}

export interface LossRange {
  readonly usualBps: number;
  readonly lowBps: number;
  readonly highBps: number;
}

export const MIN_BATCHES = 6;
const SMALLEST_BAND_BPS = 120;

/** So many of the newest batches say what is usual. */
export const LOSS_FROM_BATCHES = 30;

/** The usual loss of a coffee and the band around it. Null until there are enough batches. */
export function usualLoss(batches: readonly Batch[]): LossRange | null {
  if (batches.length < MIN_BATCHES) return null;
  const all = batches.map(lossOf);
  // The median: one burnt batch must not move what "usual" means.
  const sorted = [...all].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const usual =
    sorted.length % 2 === 1
      ? (sorted[Math.floor(mid)] ?? 0)
      : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  const away = all.map((x) => Math.abs(x - usual)).sort((a, b) => a - b);
  const band = Math.max(SMALLEST_BAND_BPS, 3 * (away[Math.floor(away.length / 2)] ?? 0));
  return { usualBps: Math.round(usual), lowBps: Math.round(usual - band), highBps: Math.round(usual + band) };
}

export const isUnusual = (batch: Batch, range: LossRange): boolean => {
  const loss = lossOf(batch);
  return loss < range.lowBps || loss > range.highBps;
};

/**
 * Batches for one coffee on one roast day: as few as possible, all the same size. A roaster has a smallest
 * batch too. Three bags are ordered and the drum needs 8 lb: then the plan says 8 lb, and `extraLb` is what
 * is left over for the shelf, to be sold as ready bags (Web 8.3, 8.25).
 */
export function batchesFor(
  greenLb: number,
  largestLb: number,
  smallestLb = 0,
): { readonly count: number; readonly eachLb: number; readonly extraLb: number } {
  if (greenLb <= 0) return { count: 0, eachLb: 0, extraLb: 0 };
  const count = Math.ceil(greenLb / largestLb - 1e-9);
  const eachLb = Math.max(greenLb / count, smallestLb);
  return { count, eachLb, extraLb: eachLb * count - greenLb };
}

/** A scale is not exact. For less than this part of a batch nobody heats a roaster up once more. */
const SCRAPS = 0.05;
/**
 * The amounts have changed while somebody roasts. What is weighed or roasted stays as it is, and only what is still missing is divided anew, so the
 * next batches have another size than the first ones. `went`: the green coffee of each batch that has begun. null: somebody only ticked it off, so
 * it was as large as planned.
 */
export function batchesAfter(
  greenLb: number,
  went: readonly (number | null)[],
  roaster: { readonly largestLb: number; readonly smallestLb: number },
): { readonly count: number; readonly eachLb: number; readonly extraLb: number } {
  const planned = batchesFor(greenLb, roaster.largestLb, roaster.smallestLb);
  const missing = greenLb - went.reduce((n: number, lb) => n + (lb ?? planned.eachLb), 0);
  if (missing <= planned.eachLb * SCRAPS)
    return { count: went.length, eachLb: planned.eachLb, extraLb: Math.max(0, -missing) };
  const more = Math.max(1, Math.ceil(missing / roaster.largestLb - SCRAPS));
  const eachLb = Math.max(Math.min(missing / more, roaster.largestLb), roaster.smallestLb);
  return { count: went.length + more, eachLb, extraLb: Math.max(0, eachLb * more - missing) };
}
