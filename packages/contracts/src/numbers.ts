import { z } from "zod";
import { Cents, Day } from "./common";

// What the pages of the owner's numbers have in common (Web 15 to 18 and 9.3). Each page checks its answer with its schema, so nothing
// leaves that is not named here. The amounts come from `packages/core/src/business`; no page works one out. Read by owner, manager and
// accountant, changed by owner and manager. Staff weigh and count, and see the review if the owner lets them.

/** What a payment is for. The same list as in core, and in the database. */
export const CostKind = z.enum([
  "sales_tax",
  "income_tax",
  "license",
  "other",
  "green",
  "bags_labels",
  "postage",
  "rent",
  "wages",
  "power_gas",
  "repairs",
  "software",
  "phone_internet",
  "cleaning",
  "accountant",
  "insurance",
  "equipment",
  "marketing",
  "loan_interest",
  "loan_payback",
  "owner_pay",
]);
export type CostKind = z.infer<typeof CostKind>;
/** Their own places. */
export const OwnPlace = z.enum(["website", "counter", "wholesale"]);
export type OwnPlace = z.infer<typeof OwnPlace>;
/** Where the money of a week went. */
export const WentLine = z.object({
  what: z.enum([
    "drinks",
    "shop",
    "postage",
    "not_sold",
    "one_offs",
    "sales",
    "beans",
    "packaging",
    "fees",
    "kept",
  ]),
  /** Whole dollars, never below zero, except for what was kept. */
  dollars: z.number(),
});
export type WentLine = z.infer<typeof WentLine>;
export const GreenOrderLine = z.object({
  lotId: z.string(),
  word: z.string(),
  name: z.string(),
  bags: z.number(),
  bagLb: z.number(),
  pounds: z.number(),
  cents: Cents,
});
export type GreenOrderLine = z.infer<typeof GreenOrderLine>;
/** What goes together to one importer. */
export const GreenOrder = z.object({
  by: Day,
  arrives: Day,
  supplierId: z.string().nullable(),
  supplier: z.string().nullable(),
  lines: z.array(GreenOrderLine),
  cents: Cents,
});
export type GreenOrder = z.infer<typeof GreenOrder>;
export const StartPage = z.object({
  started: z.boolean(),
  done: z.boolean(),
  coffees: z.number(),
  beans: z.boolean(),
  shop: z.boolean(),
  sales: z.boolean(),
});
export type StartPage = z.infer<typeof StartPage>;
