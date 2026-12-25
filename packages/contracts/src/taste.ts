import { z } from "zod";
import { Done, Taste, YourTaste } from "./common";
import { endpoint } from "./endpoint";
import { CoffeeCard, Market, MarketName, Near } from "./shop";

// Three questions, and what comes of them (Web 12.3 and 12.4, App 1.8 to 1.11 and 8.8).

export const BrewWay = z.enum(["pour_over", "espresso", "french_press", "cold_brew"]);
export type BrewWay = z.infer<typeof BrewWay>;

/** Null: skipped. */
export const TasteAnswers = z.object({
  brew: BrewWay.nullable(),
  family: Taste.nullable(),
  /** How long a 12 oz bag lasts them. */
  bagLastsDays: z.number().int().min(1).max(120).nullable(),
});
export type TasteAnswers = z.infer<typeof TasteAnswers>;

export const getTaste = endpoint({
  id: "getTaste",
  method: "GET",
  path: "/v1/shop/me/taste",
  door: "signed_in",
  what: "What somebody likes: their three answers, and what their last bags say.",
  answer: z.object({
    answers: TasteAnswers,
    /** Their last bags count, too. */
    fromOrders: z.boolean(),
    bags: z.number(),
    /** How long each bar is, from 0 to 1. */
    likes: z.record(Taste, z.number()),
    taste: YourTaste.nullable(),
  }),
});
export type TastePage = z.infer<typeof getTaste.answer>;

export const saveTaste = endpoint({
  id: "saveTaste",
  method: "PUT",
  path: "/v1/shop/me/taste",
  door: "signed_in",
  what: "The three answers. With none of them we forget what we had.",
  body: TasteAnswers,
  answer: Done,
});
export const setTasteFromOrders = endpoint({
  id: "setTasteFromOrders",
  method: "PUT",
  path: "/v1/shop/me/taste/from-orders",
  door: "signed_in",
  what: "Whether the last bags count for what somebody likes.",
  body: z.object({ on: z.boolean() }),
  answer: Done,
});

export const tasteMatches = endpoint({
  id: "tasteMatches",
  method: "GET",
  path: "/v1/shop/taste-matches",
  door: "everybody",
  what: "Three coffees of a taste, each from another roaster. Without a taste, three that can be had soonest.",
  query: z.object({ market: Market, near: Near, family: Taste.optional() }),
  answer: z.object({ market: MarketName, coffees: z.array(CoffeeCard), total: z.number() }),
});
