import { z } from "zod";

// Request and response shapes shared by the API and its clients.
// The API validates with these; the OpenAPI document is generated from them.

export * from "./account";
export * from "./answers";
export * from "./buying";
export * from "./catalog";
export * from "./common";
export * from "./connections";
export * from "./customers";
export * from "./endpoint";
export * from "./errors";
export * from "./floor";
export * from "./friends";
export * from "./hands";
export * from "./here";
export * from "./home-shelf";
export * from "./joining";
export * from "./live";
export * from "./mistakes";
export * from "./numbers";
export * from "./numbers-costs";
export * from "./numbers-customers";
export * from "./numbers-green";
export * from "./numbers-plan";
export * from "./numbers-review";
export * from "./numbers-sources";
export * from "./order-now";
export * from "./orders";
export * from "./ours-businesses";
export * from "./ours-cities";
export * from "./ours-day";
export * from "./ours-house";
export * from "./ours-listings";
export * from "./ours-money";
export * from "./ours-numbers";
export * from "./ours-problems";
export * from "./ours-rules";
export * from "./ours-shops";
export * from "./payouts";
export * from "./place";
export * from "./prepared";
export * from "./regular";
export * from "./shop";
export * from "./shop-now";
export * from "./taste";
export * from "./team";
export * from "./wallet";
export * from "./wholesale";
export * from "./wholesale-company";
export type { CompanyInput } from "./wholesale-parts";
export * from "./wholesale-shop";
export * from "./work";
export * from "./work-day";
export * from "./work-orders";
export * from "./work-problems";

export const Acquisition = z.enum(["platform", "roastery"]);
export const OrderSeq = z.enum(["first", "repeat"]);

export const ErrorResponse = z.object({
  error: z.object({
    /** One of ERROR_STATUS. A string here, because an old app has to live with a new code. */
    code: z.string(),
    message: z.string(),
    /** What the code brings along: `allowedActions`, the new total, the next roast. */
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;

export const HealthResponse = z.object({ status: z.literal("ok") });
export type HealthResponse = z.infer<typeof HealthResponse>;

export const ReadyResponse = z.object({
  status: z.enum(["ok", "unavailable"]),
  database: z.enum(["ok", "down"]),
});
export type ReadyResponse = z.infer<typeof ReadyResponse>;

/** For a monitor outside. When it says "silent", emails, refunds and payouts wait. */
export const WorkerResponse = z.object({ status: z.enum(["ok", "silent"]) });
export type WorkerResponse = z.infer<typeof WorkerResponse>;

export const CommissionQuoteQuery = z.object({
  roasteryId: z.uuid(),
  acquisition: Acquisition,
  orderSeq: OrderSeq,
  /** Item subtotal at list price, in cents. Optional: without it only the rate comes back. */
  itemSubtotalCents: z.coerce.number().int().min(0).max(10_000_000).optional(),
  /** ISO 8601 time with offset. Defaults to now. */
  at: z.iso.datetime({ offset: true }).optional(),
});
export type CommissionQuoteQuery = z.infer<typeof CommissionQuoteQuery>;

export const CommissionQuoteResponse = z.object({
  planCode: z.string(),
  acquisition: Acquisition,
  orderSeq: OrderSeq,
  /** Basis points: 2500 means 25%. */
  rateBps: z.number().int(),
  at: z.iso.datetime(),
  itemSubtotalCents: z.number().int().nullable(),
  commissionCents: z.number().int().nullable(),
});
export type CommissionQuoteResponse = z.infer<typeof CommissionQuoteResponse>;
