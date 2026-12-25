import type { PricingData } from "../pricing/types";

/**
 * Port: read fee plans and one roastery's plan assignments.
 * Real adapter: packages/adapters/src/postgres/fee-plan-reader.ts.
 * Fake: packages/core/src/testing/in-memory-fee-plans.ts.
 */
export interface FeePlanReader {
  loadPricingData(roasteryId: string): Promise<PricingData>;
}
