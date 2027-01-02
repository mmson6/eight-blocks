import type {
  DisputeNow as DisputeInCore,
  PayoutNow as PayoutInCore,
  RefundNow as RefundInCore,
} from "@eightblocks/core/live";
import { z } from "zod";
import { Day, Moment } from "./common";

// Where money is right now: a refund, a payout, and a payment that a customer took to their bank. Each situation is explained in `packages/core`, in
// `refund-now.ts`, `payout-now.ts` and `dispute-now.ts`. The compiler compares the two.

export const RefundNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("waiting"), by: Day }),
  z.object({ is: z.literal("on_its_way"), by: Day }),
  z.object({ is: z.literal("there"), by: Day }),
  z.object({ is: z.literal("came_back") }),
  z.object({ is: z.literal("by_their_bank") }),
  z.object({ is: z.literal("paid_otherwise"), at: Moment, how: z.string() }),
]) satisfies z.ZodType<RefundInCore<string>>;

export const PayoutNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("planned") }),
  z.object({ is: z.literal("sent") }),
  z.object({ is: z.literal("paid") }),
  z.object({ is: z.literal("failed"), bankSays: z.string().nullable() }),
]) satisfies z.ZodType<PayoutInCore>;

const carriedBy = z.enum(["roastery", "platform"]).nullable();
export const DisputeNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("open"), answerBy: Moment.nullable() }),
  z.object({ is: z.literal("answered") }),
  z.object({ is: z.literal("sent") }),
  z.object({ is: z.literal("won") }),
  z.object({ is: z.literal("lost"), carriedBy }),
  z.object({ is: z.literal("accepted"), carriedBy }),
]) satisfies z.ZodType<DisputeInCore<string>>;
