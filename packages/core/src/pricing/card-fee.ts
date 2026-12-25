import { assertBps, type Cents, cents } from "../shared/money";

/** What the card company takes from one payment: a share of it and a fixed part (`market.card_rate_bps`, `card_fixed_cents`). */
export interface CardRate {
  readonly rateBps: number;
  readonly fixed: Cents;
}

/**
 * The fee of one payment, split between its orders by what each of them costs. One payment has one fixed
 * part, however many roasters are in it. Worked out on the running total, so the parts always add up to
 * the fee of the whole payment.
 */
export function cardFees(rate: CardRate, totals: readonly Cents[]): Cents[] {
  assertBps(rate.rateBps);
  const all = totals.reduce<number>((sum, t) => sum + t, 0);
  if (totals.some((t) => t < 0)) throw new RangeError("A payment has no negative part");
  if (all === 0) return totals.map(() => cents(0));
  // In ten-thousandths of a cent, so nothing is rounded before the end.
  const whole = all * rate.rateBps + rate.fixed * 10_000;
  let paid = 0;
  let given = 0;
  return totals.map((total) => {
    paid += total;
    const upTo = Math.floor((whole * paid) / (all * 10_000) + 0.5 + 1e-9);
    const share = upTo - given;
    given = upTo;
    return cents(share);
  });
}
