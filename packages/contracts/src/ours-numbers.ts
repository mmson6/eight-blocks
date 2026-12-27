import { z } from "zod";
import { Cents, Day } from "./common";
import { endpoint } from "./endpoint";

// Whether Eight Blocks works (Web 10.29). An owner's own numbers are closed to us, and nothing of them is in here.

/** `look`: between good and a warning. `too_few`: nobody can say anything yet. */
const Verdict = z.enum(["good", "look", "worry", "too_few"]);
const Share = z.object({
  part: z.number(),
  of: z.number(),
  /** Parts of ten thousand. Null: there was nothing to count. */
  bps: z.number().nullable(),
  verdict: Verdict,
});

export const getHowItGoes = endpoint({
  id: "getHowItGoes",
  method: "GET",
  path: "/v1/admin/how-it-goes",
  door: "us",
  what: "The numbers that say whether Eight Blocks works: orders and new people week by week, and five shares with their marks.",
  query: z.object({
    /** Only the shops of one city. */
    city: z.string().max(60).optional(),
  }),
  answer: z.object({
    today: Day,
    cities: z.array(z.object({ slug: z.string(), name: z.string() })),
    /** Whole weeks from Monday to Sunday, the oldest first. */
    weeks: z.array(
      z.object({ from: Day, until: Day, orders: z.number(), coffeeCents: Cents, newCustomers: z.number() }),
    ),
    orders: Verdict,
    shares: z.object({
      /** First order two to four months ago, and one more within sixty days. */
      again: Share,
      /** Of orders by people near the shop: picked up, and not shipped. The last thirty days. */
      nearby_pickup: Share,
      on_time: Share,
      /** Regular orders that ran thirty days ago and have stopped since. */
      stops: Share,
      /** Of all orders of ninety days. */
      largest_shop: Share,
    }),
    /** Null: only one shop has had orders. */
    largestShop: z.string().nullable(),
  }),
});
export type HowItGoes = z.infer<typeof getHowItGoes.answer>;
