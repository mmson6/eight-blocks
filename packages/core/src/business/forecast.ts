/**
 * How many bags to expect. Plain on purpose, so an owner can check it by hand:
 * the average of the last eight weeks, where recent weeks count more, times the season.
 * It also says how wrong it has been lately, and shows a range instead of one number.
 */
export interface ForecastInput {
  /** Bags per week, oldest first. Only complete weeks. */
  readonly history: readonly number[];
  readonly horizon: number;
  /** One factor for each week of history and then each week ahead. 1 is a normal week. */
  readonly season?: readonly number[];
  /** Bags added by hand for each week ahead: a market, a new wholesale customer. */
  readonly extra?: readonly number[];
}

export interface ForecastPoint {
  readonly expected: number;
  /** Eight of ten weeks land between low and high. */
  readonly low: number;
  readonly high: number;
}

export interface Forecast {
  readonly points: readonly ForecastPoint[];
  /** Average miss of the last weeks, in percent. Null until there is enough history to test. */
  readonly missPct: number | null;
  readonly weeksTested: number;
}

export const WINDOW = 8;
export const MIN_WEEKS = 4;
const EIGHT_OF_TEN = 1.28;
const SMALLEST_SPREAD = 0.08;

const at = (list: readonly number[] | undefined, i: number, fallback: number): number =>
  list?.[i] ?? fallback;

/** Weighted average of the weeks before `end`, with the season taken out. Newest weighs most. */
function levelBefore(input: ForecastInput, end: number): number {
  const start = Math.max(0, end - WINDOW);
  let sum = 0;
  let weights = 0;
  for (let i = start; i < end; i++) {
    const weight = i - start + 1;
    sum += (weight * at(input.history, i, 0)) / at(input.season, i, 1);
    weights += weight;
  }
  return weights === 0 ? 0 : sum / weights;
}

export function forecast(input: ForecastInput): Forecast {
  const n = input.history.length;
  if (n < MIN_WEEKS) throw new RangeError(`A forecast needs at least ${MIN_WEEKS} complete weeks`);

  // Test it on the past: what would it have said one week before, for each of the last weeks?
  const misses: number[] = [];
  for (let i = Math.max(MIN_WEEKS, n - WINDOW); i < n; i++) {
    const real = at(input.history, i, 0);
    if (real === 0) continue;
    misses.push((levelBefore(input, i) * at(input.season, i, 1) - real) / real);
  }
  const spread = Math.max(
    SMALLEST_SPREAD,
    misses.length === 0 ? 0.25 : Math.sqrt(misses.reduce((s, m) => s + m * m, 0) / misses.length),
  );

  const level = levelBefore(input, n);
  const points = Array.from({ length: input.horizon }, (_, h): ForecastPoint => {
    const base = level * at(input.season, n + h, 1);
    const extra = at(input.extra, h, 0);
    // Further away is less sure.
    const width = base * spread * EIGHT_OF_TEN * Math.sqrt(1 + 0.2 * h);
    return {
      expected: Math.round(base + extra),
      low: Math.max(0, Math.round(base + extra - width)),
      high: Math.round(base + extra + width),
    };
  });

  return {
    points,
    missPct:
      misses.length === 0
        ? null
        : Math.round((misses.reduce((s, m) => s + Math.abs(m), 0) / misses.length) * 100),
    weeksTested: misses.length,
  };
}

/** Season factors from one full year of weeks, moved halfway to 1 because one year can be luck. */
export function seasonFrom(year: readonly number[]): number[] {
  const mean = year.reduce((s, x) => s + x, 0) / Math.max(1, year.length);
  if (mean === 0) return year.map(() => 1);
  return year.map((_, i) => {
    const around = [-1, 0, 1].map((d) => at(year, (i + d + year.length) % year.length, mean));
    const smooth = around.reduce((s, x) => s + x, 0) / 3 / mean;
    return 1 + (smooth - 1) * 0.5;
  });
}
