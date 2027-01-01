import type { TalkNow as TalkInCore } from "@eightblocks/core/live";
import { z } from "zod";
import { Moment } from "./common";

// What is true about a conversation right now, as the server has decided it. Each situation and its facts are explained in
// `packages/core/src/problems/talk-now.ts`. The compiler compares the two.

export const TalkNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("open"), answerBy: Moment, isLate: z.boolean() }),
  z.object({ is: z.literal("answered") }),
  z.object({ is: z.literal("solved"), inMinutes: z.number(), isRecent: z.boolean() }),
  z.object({ is: z.literal("all_right") }),
  z.object({ is: z.literal("closed"), isRecent: z.boolean() }),
]) satisfies z.ZodType<TalkInCore<string>>;
