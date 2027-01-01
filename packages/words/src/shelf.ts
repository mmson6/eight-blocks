import type { CoffeeNow } from "@eightblocks/core/live";
import { monthDay, shortCoffee, weekdayShort } from "./base";
import { type Says, say } from "./says";

// The coffees of a shop, for whoever works there. The website and the app for roasteries say the same (docs/WORDS.md, part 8).

export type CoffeeNeed = "name" | "taste" | "price" | "roast_day" | "ingredients" | "organic_certificate";

/** What a coffee still needs before it can go on sale (docs/WORDS.md, part 8). */
export const COFFEE_NEEDS: Readonly<Record<CoffeeNeed, string>> = {
  name: "Give it a name.",
  taste: "Pick one of three tastes. Customers filter by it.",
  price: "Set a price for one size.",
  roast_day: "Without a day or a ready bag it cannot go on sale.",
  ingredients: "A flavor was added. Write down what is in it: the law wants the list on the page.",
  organic_certificate: "It says organic. Add the certificate, or take the word out.",
};
/** The same in a list, after "Draft". */
export const COFFEE_NEEDS_SHORT: Readonly<Record<CoffeeNeed, string>> = {
  name: "no name",
  taste: "no taste",
  price: "no price",
  roast_day: "no roast day",
  ingredients: "no ingredients",
  organic_certificate: "no certificate",
};
/** What was typed is no number of bags. */
export const MOST_BAGS_WRONG =
  "The most bags in one roast is a number such as 40. Without a limit, leave it empty.";
/** "At most 40 bags", as somebody typed it. null: no limit. false: that is no number of bags. */
export function mostBags(typed: string): number | null | false {
  const text = typed.trim();
  if (text === "") return null;
  return /^\d{1,4}$/.test(text) && Number(text) > 0 ? Number(text) : false;
}
export const BEST_DAYS_WRONG = "Say from which day until which day it is at its best, such as 7 and 28.";
/** Which number of a coffee our server did not take, by the names that it gives the fields. null: it was something else. */
export function numberWrong(details: Readonly<Record<string, unknown>>): string | null {
  const { field, fields } = details;
  const names = [field, ...(Array.isArray(fields) ? fields : [])];
  if (names.includes("maxBags") || names.includes("maxPerRoast")) return MOST_BAGS_WRONG;
  return names.includes("bestFrom") || names.includes("bestUntil") ? BEST_DAYS_WRONG : null;
}
export const COFFEE_WARNINGS: Readonly<Record<"no_photo" | "unusual_price" | "leads_elsewhere", string>> = {
  no_photo: "No photo yet. Until then customers see a bag in your color.",
  unusual_price: "The price is far from your other coffees. Is it right?",
  leads_elsewhere:
    "There is a web address in your text. Please take it out: people we bring should not be sent to another store.",
};

export interface CoffeeStand {
  readonly words: string;
  readonly tone?: "good" | "look" | "bad";
}
interface OnShelf {
  readonly missing: readonly CoffeeNeed[];
  readonly greenEndsOn?: string | null;
}
const STANDS: Says<CoffeeNow, [OnShelf], CoffeeStand> = {
  draft: (_, { missing: [first] }) => ({
    words: first ? `Draft, ${COFFEE_NEEDS_SHORT[first]}` : "Draft, ready to publish",
  }),
  archived: () => ({ words: "Archived" }),
  on_sale: ({ next }, { greenEndsOn }) =>
    next === null
      ? { words: "On sale, no roast planned" }
      : greenEndsOn
        ? { words: `Green ends ${monthDay(greenEndsOn)}`, tone: "look" }
        : { words: "On sale", tone: "good" },
  out_once: ({ on }) => ({ words: `Sold out for ${monthDay(on)}`, tone: "look" }),
  sold_out: ({ part }) => ({
    words: part ? `Sold out until ${shortCoffee(part)} is back` : "Sold out",
    tone: "look",
  }),
  season_over: () => ({ words: "Season over" }),
};
/** How a coffee stands, for its team. */
export const standOfCoffee = (c: OnShelf & { readonly state: CoffeeNow }): CoffeeStand =>
  say(STANDS, c.state, c);

/** "Tue", "Tue, Thu": the week starts on Monday. */
export const daysShort = (days: readonly number[]): string =>
  days.length === 0
    ? "Not set"
    : [...new Set(days)]
        .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
        .map(weekdayShort)
        .join(", ");

/** The size that stands in a list. */
export const mainSize = <S extends { readonly available: boolean }>(c: {
  readonly sizes: readonly S[];
}): S | null => c.sizes.find((s) => s.available) ?? c.sizes[0] ?? null;

/** "$21", "21.50" → cents. null: no price. */
export function centsTyped(typed: string): number | null {
  const clean = typed.replace(/[$\s,]/g, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}
/** 5200 → "52.00", as it stands in a field. */
export const centsInField = (cents: number): string => (cents / 100).toFixed(2);

/** "2 lb", "12 oz", "250 g" → grams, for a person who types the size of a bag. */
export function gramsTyped(typed: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(oz|ounces?|lbs?|pounds?|g|grams?|kg)?\s*$/i.exec(typed);
  if (!m?.[1]) return null;
  const amount = Number(m[1]);
  const unit = (m[2] ?? "oz").toLowerCase();
  const each = unit.startsWith("k")
    ? 1000
    : unit.startsWith("g")
      ? 1
      : unit.startsWith("l") || unit.startsWith("p")
        ? 453.59237
        : 28.349523125;
  const grams = Math.round(amount * each);
  return grams >= 20 && grams <= 20_000 ? grams : null;
}
