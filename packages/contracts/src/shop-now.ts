import type {
  ListingNow as ListingInCore,
  PaperNow as PaperInCore,
  ShopNow as ShopInCore,
} from "@eightblocks/core/live";
import { z } from "zod";
import { Day, Moment } from "./common";

// How a shop, its page in our list and its papers stand, as packages/core/src/directory/shop-now.ts decides it.

export const HeldBecause = z.enum([
  "license_ran_out",
  "agreement_missing",
  "details_unconfirmed",
  "bank_missing",
  "us",
]);
export type HeldBecause = z.infer<typeof HeldBecause>;

export const ShopNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("page_only") }),
  z.object({ is: z.literal("setting_up") }),
  z.object({ is: z.literal("open") }),
  z.object({
    is: z.literal("paused"),
    since: Moment.nullable(),
    until: Day.nullable(),
    note: z.string().nullable(),
  }),
  z.object({
    is: z.literal("held"),
    because: HeldBecause,
    note: z.string().nullable(),
    licenseEnded: Day.nullable(),
  }),
  z.object({ is: z.literal("ending"), lastOrderOn: Day }),
  z.object({ is: z.literal("closed"), on: Day.nullable() }),
]) satisfies z.ZodType<ShopInCore<string>>;
export type ShopNow = z.infer<typeof ShopNow>;

export const ListingNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("draft") }),
  z.object({ is: z.literal("ours") }),
  z.object({ is: z.literal("theirs"), takesOrders: z.boolean() }),
  z.object({ is: z.literal("down"), at: Moment.nullable(), by: z.string(), because: z.string() }),
]) satisfies z.ZodType<ListingInCore<string>>;
export type ListingNow = z.infer<typeof ListingNow>;

export const PaperNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("waits"), until: Day.nullable() }),
  z.object({ is: z.literal("counts"), until: Day.nullable(), checkedOn: Day.nullable() }),
  z.object({ is: z.literal("ran_out"), until: Day }),
  z.object({ is: z.literal("refused"), note: z.string().nullable() }),
]) satisfies z.ZodType<PaperInCore>;
export type PaperNow = z.infer<typeof PaperNow>;
