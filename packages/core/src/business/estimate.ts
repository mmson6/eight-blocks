import { type Cents, cents } from "../shared/money";

/** Sales of a place where we know every bag: Hereabouts, or a place that sent a file. */
export interface KnownSales {
  readonly sales: Cents;
  readonly beans: Cents;
  readonly packaging: Cents;
  readonly bags: number;
}

export interface Estimate {
  readonly beans: Cents;
  readonly packaging: Cents;
  readonly bags: number;
}

/**
 * One typed number says how many dollars came in, not which coffee went out. Until a file says
 * more, we take the same shares as in the places we know. The page then says "about".
 * Null when nothing is known yet: pass one bag of each coffee on sale, at its price, instead.
 */
export function estimateFromTotal(total: Cents, known: readonly KnownSales[]): Estimate | null {
  const sum = (pick: (k: KnownSales) => number): number => known.reduce((a, k) => a + pick(k), 0);
  const sales = sum((k) => k.sales);
  if (sales <= 0 || total < 0) return null;
  const share = total / sales;
  return {
    beans: cents(Math.round(sum((k) => k.beans) * share)),
    packaging: cents(Math.round(sum((k) => k.packaging) * share)),
    bags: Math.round(sum((k) => k.bags) * share),
  };
}
