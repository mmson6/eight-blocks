/**
 * Money is integer cents. Never a float (CLAUDE.md rule 3).
 * The brand stops a plain number from being passed where money is expected.
 */
export type Cents = number & { readonly __unit: "cents" };

export function cents(amount: number): Cents {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`Money must be a whole number of cents, got ${amount}`);
  }
  return amount as Cents;
}

/** Basis points. 10000 = 100%, 2500 = 25%. Rates are stored this way so they stay integers. */
export function assertBps(rateBps: number): void {
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10_000) {
    throw new RangeError(`Rate must be 0-10000 basis points, got ${rateBps}`);
  }
}

/**
 * amount x rate, rounded to the nearest cent, halves rounded up.
 * This is the one place a percentage turns into cents.
 * Example: 2200 cents at 2500 bps is 550 cents.
 */
export function applyRate(amount: Cents, rateBps: number): Cents {
  assertBps(rateBps);
  if (amount < 0) {
    throw new RangeError("applyRate expects a non-negative amount");
  }
  return cents(Math.floor((amount * rateBps + 5_000) / 10_000));
}

/** "$15.56". For logs and tests. UI formatting lives in the web app. */
export function formatUsd(amount: Cents): string {
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);
  const dollars = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  return `${sign}$${dollars}.${rest}`;
}

/**
 * Whole dollars for a list whose total stands on the same page. Rounding each part alone can end
 * a dollar off, and an owner with a calculator would find it and stop trusting the page.
 * Pass `total` when the total is itself shown from two rounded numbers.
 * Pass `asIs` (positions) for parts that stand alone on another page, such as the weekly cost of the
 * shop: they keep their own rounding, so nobody reads $1,100 here and $1,099 there.
 */
export function dollarsThatAddUp(
  parts: readonly Cents[],
  total?: number,
  asIs: readonly number[] = [],
): number[] {
  const exact = parts.map((part) => part / 100);
  const shown = exact.map((dollars) => Math.round(dollars));
  if (parts.length === 0) return shown;
  let off =
    (total ?? Math.round(exact.reduce((sum, d) => sum + d, 0))) - shown.reduce((sum, d) => sum + d, 0);
  const step = Math.sign(off);
  const canMove = (i: number) => asIs.length >= parts.length || !asIs.includes(i);
  for (; off !== 0; off -= step) {
    // Move the part that is furthest from its true value in the direction we need.
    const missing = exact.map((dollars, i) =>
      canMove(i) ? (dollars - (shown[i] ?? 0)) * step : Number.NEGATIVE_INFINITY,
    );
    const pick = missing.indexOf(Math.max(...missing));
    shown[pick] = (shown[pick] ?? 0) + step;
  }
  return shown;
}

/**
 * An amount shared out by weight, to the cent. What is left after rounding down goes to the parts that lost the most by
 * it. With no weight at all the first part gets everything.
 */
export function shareOut(amount: Cents, weights: readonly number[]): Cents[] {
  const whole = weights.reduce((n, w) => n + w, 0);
  if (weights.length === 0) return [];
  if (whole <= 0) return weights.map((_, i) => cents(i === 0 ? amount : 0));
  const exact = weights.map((w) => (amount * w) / whole);
  const parts = exact.map(Math.floor);
  const order = exact.map((e, i) => ({ i, rest: e - Math.floor(e) })).sort((a, b) => b.rest - a.rest);
  let left = amount - parts.reduce((n, p) => n + p, 0);
  for (const { i } of order) {
    if (left <= 0) break;
    parts[i] = (parts[i] ?? 0) + 1;
    left--;
  }
  return parts.map((p) => cents(p));
}
