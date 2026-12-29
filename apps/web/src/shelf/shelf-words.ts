import type { CoffeeLine, CoffeeMissing, CoffeeWarning } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

/** What a coffee still needs before it can go on sale (docs/WORDS.md, part 8). */
export const MISSING: Readonly<Record<CoffeeMissing, string>> = {
  name: "Give it a name.",
  taste: "Pick one of three tastes. Customers filter by it.",
  price: "Set a price for one size.",
  roast_day: "Without a day or a ready bag it cannot go on sale.",
  ingredients: "A flavor was added. Write down what is in it: the law wants the list on the page.",
  organic_certificate: "It says organic. Add the certificate, or take the word out.",
};
/** The same in a list, after "Draft". */
export const MISSING_SHORT: Readonly<Record<CoffeeMissing, string>> = {
  name: "no name",
  taste: "no taste",
  price: "no price",
  roast_day: "no roast day",
  ingredients: "no ingredients",
  organic_certificate: "no certificate",
};
export const WARNING: Readonly<Record<CoffeeWarning, string>> = {
  no_photo: "No photo yet. Until then customers see a bag in your color.",
  unusual_price: "The price is far from your other coffees. Is it right?",
  leads_elsewhere:
    "There is a web address in your text. Please take it out: people we bring should not be sent to another store.",
};

/** The chips over the list of coffees. */
export const SHOWN = [
  ["all", "All"],
  ["on_sale", "On sale"],
  ["ready", "Ready now"],
  ["drafts", "Drafts"],
  ["archived", "Archived"],
] as const;
export type Shown = (typeof SHOWN)[number][0];
export const isShown = (word: string | undefined): word is Shown => SHOWN.some(([key]) => key === word);

export interface Stand {
  readonly words: string;
  readonly tone?: "good" | "look" | "bad";
}
/** How a coffee stands, for its team. */
export function standOf(
  c: Pick<CoffeeLine, "status" | "saleState" | "missing"> &
    Partial<Pick<CoffeeLine, "greenEndsOn" | "without">>,
): Stand {
  if (c.status === "archived") return { words: "Archived" };
  if (c.status === "draft") {
    const [first] = c.missing;
    return { words: first ? `Draft, ${MISSING_SHORT[first]}` : "Draft, ready to publish" };
  }
  if (c.saleState === "sold_out") return { words: "Sold out", tone: "look" };
  if (c.saleState === "season_over") return { words: "Season over" };
  if (c.without) return { words: `Sold out for ${w.monthDay(c.without)}`, tone: "look" };
  if (c.greenEndsOn) return { words: `Green ends ${w.monthDay(c.greenEndsOn)}`, tone: "look" };
  return { words: "On sale", tone: "good" };
}

/** "Tue", "Tue, Thu": the week starts on Monday. */
export const daysShort = (days: readonly number[]): string =>
  days.length === 0
    ? "Not set"
    : [...new Set(days)]
        .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
        .map(w.weekdayShort)
        .join(", ");

/** The size that stands in a list. */
export const mainSize = (c: Pick<CoffeeLine, "sizes">) =>
  c.sizes.find((s) => s.available) ?? c.sizes[0] ?? null;

/** "$21", "21.50" → cents. null: no price. */
export function centsFrom(typed: string): number | null {
  const clean = typed.replace(/[$\s,]/g, "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}
/** 5200 → "52.00", as it stands in a field. */
export const inField = (cents: number): string => (cents / 100).toFixed(2);

/** "2 lb", "12 oz", "250 g" → grams, for a person who types the size of a bag. */
export function gramsFrom(typed: string): number | null {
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

export const METHODS = {
  v60: "V60",
  chemex: "Chemex",
  french_press: "French press",
  aeropress: "AeroPress",
  espresso: "Espresso",
  drip: "Drip machine",
  cold_brew: "Cold brew",
} as const;

export const ALL_GRINDS = ["whole_bean", "drip", "espresso", "french_press"] as const;
