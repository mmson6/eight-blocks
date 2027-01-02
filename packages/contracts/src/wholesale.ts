import type {
  AccountNow as AccountInCore,
  CertificateNow as CertificateInCore,
  InvoiceNow as InvoiceInCore,
  BusinessOrderNow as OrderInCore,
} from "@eightblocks/core/live";
import { z } from "zod";
import { Cents, Day, Grind, Moment } from "./common";

// Businesses that buy 5 lb bags (Web 13.8 to 13.14), and the roasters who supply them (13.4 to 13.7). The rules are in
// docs/WHOLESALE.md. Whoever is in no company of this name gets "not found", as if it did not exist.

export const CompanyKind = z.enum(["office", "cafe", "shop", "restaurant"]);
export type CompanyKind = z.infer<typeof CompanyKind>;
export const GetsThere = z.enum(["delivery", "shipping", "pickup"]);
export type GetsThere = z.infer<typeof GetsThere>;
export const Pays = z.enum(["here", "month", "delivery"]);
export type Pays = z.infer<typeof Pays>;
export const AccountNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("asked") }),
  z.object({ is: z.literal("open"), pays: Pays, payDays: z.number().nullable() }),
  z.object({ is: z.literal("declined") }),
  z.object({ is: z.literal("closed") }),
]) satisfies z.ZodType<AccountInCore>;
export type AccountNow = z.infer<typeof AccountNow>;
export const CertificateNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("waits") }),
  z.object({ is: z.literal("counts"), until: Day }),
  z.object({ is: z.literal("ends_soon"), until: Day }),
  z.object({ is: z.literal("ran_out"), until: Day }),
]) satisfies z.ZodType<CertificateInCore>;
export type CertificateNow = z.infer<typeof CertificateNow>;
export const BusinessOrderNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("asked"), withAccount: z.boolean() }),
  z.object({ is: z.literal("without_roast") }),
  z.object({
    is: z.literal("goes_out"),
    on: Day,
    isToday: z.boolean(),
    roast: z.enum(["open", "closed", "today", "over"]),
  }),
  z.object({ is: z.literal("was_due"), on: Day }),
  z.object({ is: z.literal("stays_in_shop") }),
  z.object({ is: z.literal("went_out"), at: Moment, undoUntil: Moment.nullable() }),
  z.object({ is: z.literal("declined"), because: z.string().nullable() }),
  z.object({ is: z.literal("no_answer") }),
  z.object({
    is: z.literal("called_off"),
    by: z.enum(["company", "roastery", "clock"]),
    because: z.string().nullable(),
  }),
]) satisfies z.ZodType<OrderInCore<string>>;
export type BusinessOrderNow = z.infer<typeof BusinessOrderNow>;
export const InvoiceNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("grows") }),
  z.object({ is: z.literal("due") }),
  z.object({ is: z.literal("late"), days: z.number(), stopsOrders: z.boolean() }),
  z.object({ is: z.literal("on_its_way") }),
  z.object({ is: z.literal("paid"), at: Moment, with: z.enum(["card", "bank", "outside"]) }),
  z.object({ is: z.literal("nothing_left") }),
]) satisfies z.ZodType<InvoiceInCore<string>>;
export type InvoiceNow = z.infer<typeof InvoiceNow>;
export const BusinessOrderKind = z.enum(["order", "regular", "event", "sample"]);
export const BusinessLine = z.object({
  rowId: z.string(),
  name: z.string(),
  bags: z.number(),
  grams: z.number(),
  priceCents: Cents,
});
/** One order: one roaster and one roast. */
export const BusinessOrder = z.object({
  number: z.string(),
  kind: BusinessOrderKind,
  state: BusinessOrderNow,
  lines: z.array(BusinessLine),
  coffeeCents: Cents,
  taxCents: Cents,
  roastOn: Day.nullable(),
  goesOutOn: Day.nullable(),
  getsThere: GetsThere,
  /** Until then the company can change it. Null: it has no roast. */
  openUntil: Moment.nullable(),
  timeZone: z.string(),
  grind: Grind,
  event: z.object({ on: Day, people: z.number().nullable() }).nullable(),
  words: z.string().nullable(),
  tracking: z.string().nullable(),
  createdAt: Moment,
});
export type BusinessOrder = z.infer<typeof BusinessOrder>;
