import type { Generated } from "kysely";

/**
 * Kysely table types. Hand-written for the tables used so far; the source of truth is
 * db/migrations. When a slice touches a new table, add it here in the same change.
 * (Generating this file with kysely-codegen is a later convenience, not done yet.)
 */
export interface FeePlanTable {
  id: Generated<string>;
  code: string;
  name: string;
  created_at: Generated<Date>;
}

export interface FeeRuleTable {
  id: Generated<string>;
  fee_plan_id: string;
  acquisition: "platform" | "roastery";
  order_seq: "first" | "repeat" | "any";
  rate_bps: number;
}

export interface RoasteryFeeAssignmentTable {
  id: Generated<string>;
  roastery_id: string;
  fee_plan_id: string;
  starts_at: Date;
  ends_at: Date | null;
}

export interface MarketTable {
  id: Generated<string>;
  slug: string;
  name: string;
  status: Generated<"planned" | "live" | "paused">;
  timezone: string;
  center_lat: number;
  center_lng: number;
  shipping_regions: Generated<string[]>;
}

export interface RoasteryTable {
  id: Generated<string>;
  market_id: string;
  slug: string;
  name: string;
  status: Generated<"page_only" | "onboarding" | "active" | "paused" | "offboarded">;
  /** IANA zone, copied from the market when the roastery is created. */
  timezone: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface DB {
  market: MarketTable;
  fee_plan: FeePlanTable;
  fee_rule: FeeRuleTable;
  roastery_fee_assignment: RoasteryFeeAssignmentTable;
  roastery: RoasteryTable;
}
