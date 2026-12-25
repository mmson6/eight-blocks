import type { FeePlanReader } from "../ports/fee-plan-reader";
import { commissionCents, commissionFor } from "../pricing/commission";
import type { Acquisition, FeeQuote, OrderSeq } from "../pricing/types";
import type { Clock } from "../shared/clock";
import { type Cents, cents } from "../shared/money";

export interface QuoteCommissionInput {
  readonly roasteryId: string;
  readonly acquisition: Acquisition;
  readonly orderSeq: OrderSeq;
  /** If given, the result also carries the commission in cents. */
  readonly itemSubtotalCents?: number | undefined;
  /** Defaults to now. Pass a date to answer "what would this have cost on that day?". */
  readonly at?: Date | undefined;
}

export interface QuoteCommissionResult {
  readonly quote: FeeQuote;
  readonly at: Date;
  readonly itemSubtotalCents: Cents | null;
  readonly commissionCents: Cents | null;
}

export interface QuoteCommissionDeps {
  readonly feePlans: FeePlanReader;
  readonly clock: Clock;
}

export type QuoteCommission = (input: QuoteCommissionInput) => Promise<QuoteCommissionResult>;

/**
 * Use case: "what commission would this order pay?".
 * This is the first use case wired end to end (M0). The admin fee simulator (M5) and
 * checkout (M3) build on the same `commissionFor`.
 */
export function makeQuoteCommission({ feePlans, clock }: QuoteCommissionDeps): QuoteCommission {
  return async (input) => {
    const at = input.at ?? clock.now();
    const data = await feePlans.loadPricingData(input.roasteryId);
    const quote = commissionFor(data, {
      acquisition: input.acquisition,
      orderSeq: input.orderSeq,
      at,
    });

    if (input.itemSubtotalCents === undefined) {
      return { quote, at, itemSubtotalCents: null, commissionCents: null };
    }
    const subtotal = cents(input.itemSubtotalCents);
    return {
      quote,
      at,
      itemSubtotalCents: subtotal,
      commissionCents: commissionCents(quote, subtotal),
    };
  };
}
