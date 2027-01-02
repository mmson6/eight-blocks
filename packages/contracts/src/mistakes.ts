import { z } from "zod";
import { Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";

// "That is our mistake, and we already know about it." How we know (Web 10.30).

export const tellMistake = endpoint({
  id: "tellMistake",
  method: "POST",
  path: "/v1/shop/mistakes",
  door: "everybody",
  // Fewer than it takes to ring a phone, so nobody alone can do that.
  limit: { most: 10, per: "day" },
  what: "A page of ours stopped where it should not. The website, the browser and the app say where and what the program said, and nothing about whom it hit.",
  body: z.object({
    side: z.enum(["website", "browser", "app"]),
    /** The pattern of the page: `/[market]/roasters/[slug]`. */
    place: z.string().min(1).max(300),
    said: z.string().min(1).max(1000),
  }),
  answer: Done,
});

export const OurMistake = z.object({
  id: z.uuid(),
  side: z.enum(["api", "worker", "website", "browser", "app"]),
  place: z.string(),
  said: z.string(),
  times: z.number(),
  firstAt: Moment,
  lastAt: Moment,
  /** The word to look for in the log. */
  trace: z.string().nullable(),
  /** "Safari on iPhone", from a browser. "Our app 1.4 on iPhone", from the app. */
  device: z.string().nullable(),
  fixedAt: Moment.nullable(),
});
export type OurMistake = z.infer<typeof OurMistake>;

export const listMistakes = endpoint({
  id: "listMistakes",
  method: "GET",
  path: "/v1/admin/mistakes",
  door: "us",
  what: "What our own programs could not do in the last 30 days: where, what they said, how often. The open ones first.",
  answer: z.object({ today: Day, timeZone: z.string(), mistakes: z.array(OurMistake) }),
});
export type MistakesPage = z.infer<typeof listMistakes.answer>;

export const fixMistake = endpoint({
  id: "fixMistake",
  method: "POST",
  path: "/v1/admin/mistakes/:id/fixed",
  door: "us",
  what: "It is fixed. If it comes back, it is open again and we hear of it once more.",
  params: z.object({ id: z.uuid() }),
  answer: Done,
});
