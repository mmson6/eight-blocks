import type {
  ReportAtShop as AtShopInCore,
  ReportForUs as ForUsInCore,
  ReportNow as ReportInCore,
  TalkNow as TalkInCore,
} from "@eightblocks/core/live";
import { z } from "zod";
import { Moment } from "./common";

// What is true right now about a report of a problem and about a conversation with us, as the server has decided it. Each situation and its facts are
// explained in `report-now.ts` and `talk-now.ts` in `packages/core/src/problems`. The compiler compares the two.

const Given = z.enum(["new_bag", "refund", "nothing"]);
const AsksShop = z.object({ is: z.literal("asks_shop"), answerBy: Moment });
const TheyChoose = z.object({ is: z.literal("they_choose") });
const Disagreed = z.object({ is: z.literal("disagreed"), given: Given });

const REPORT = [
  z.object({ is: z.literal("tries_tip") }),
  z.object({ is: z.literal("needs_photo") }),
  AsksShop,
  z.object({ is: z.literal("with_us"), answerBy: Moment, isSecond: z.boolean() }),
  z.object({ is: z.literal("we_call") }),
  TheyChoose,
  z.object({ is: z.literal("solved"), given: Given, at: Moment.nullable() }),
  z.object({ is: z.literal("said_no"), at: Moment.nullable(), mayAskAgain: z.boolean() }),
  z.object({ is: z.literal("closed") }),
] as const;
export const ReportNow = z.discriminatedUnion("is", REPORT) satisfies z.ZodType<ReportInCore<string>>;
export const ReportForUs = z.discriminatedUnion("is", [...REPORT, Disagreed]) satisfies z.ZodType<
  ForUsInCore<string>
>;
export type ReportForUs = z.infer<typeof ReportForUs>;
export const ReportAtShop = z.discriminatedUnion("is", [
  AsksShop,
  z.object({ is: z.literal("with_us") }),
  z.object({ is: z.literal("we_call"), given: Given }),
  TheyChoose,
  z.object({ is: z.literal("solved"), given: Given }),
  Disagreed,
  z.object({ is: z.literal("settled"), given: Given, shopWasRight: z.boolean() }),
  z.object({ is: z.literal("nothing") }),
]) satisfies z.ZodType<AtShopInCore<string>>;

export const TalkNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("open"), answerBy: Moment, isLate: z.boolean() }),
  z.object({ is: z.literal("answered") }),
  z.object({ is: z.literal("solved"), inMinutes: z.number(), isRecent: z.boolean() }),
  z.object({ is: z.literal("all_right") }),
  z.object({ is: z.literal("closed"), isRecent: z.boolean() }),
]) satisfies z.ZodType<TalkInCore<string>>;
