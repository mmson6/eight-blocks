import type { CoffeeColor } from "../../catalog/color";
import type { FlavorFamily } from "../../catalog/publish";

// The made-up shop for the people who try our apps before they go out (docs/decisions/0041). Everything in it is invented, and it says so itself.

/** Nobody ever gets a letter at an address that ends like this. The name is kept free for that (RFC 2606). */
export const NOBODYS_INBOX = ".invalid";

export type SampleGrind = "whole_bean" | "drip" | "espresso" | "french_press";
export interface SampleCoffeeForTrying {
  readonly slug: string;
  readonly name: string;
  readonly color: CoffeeColor;
  readonly taste: FlavorFamily;
  readonly roast: "light" | "medium" | "dark";
  readonly notes: readonly string[];
  readonly origin: string;
  readonly decaf?: true;
  readonly cents: number;
  readonly twoPounds?: number;
  /** Bags that anybody can buy, from the roast of the day before. */
  readonly readyBags?: number;
}

export const SAMPLE_CITY_FOR_TRYING = { slug: "sample-city", name: "Sample City" } as const;
export const SAMPLE_SHOP_FOR_TRYING = {
  slug: "sample-street-coffee",
  name: "Sample Street Coffee",
  street: "100 Sample Street",
  story:
    "This shop is made up. It is here so that somebody can try our apps before they go out. Nobody roasts in it, and nothing in it costs money.",
  machine: { name: "Drum roaster", largestLb: 24, smallestLb: 5 },
} as const;

export const SAMPLE_COFFEES: readonly SampleCoffeeForTrying[] = [
  {
    slug: "ethiopia-guji",
    name: "Ethiopia Guji",
    color: "raspberry",
    taste: "fruity_bright",
    roast: "light",
    notes: ["jasmine", "peach", "black tea"],
    origin: "Guji, Ethiopia",
    cents: 2200,
    twoPounds: 5200,
  },
  {
    slug: "house-espresso",
    name: "House Espresso",
    color: "chocolate",
    taste: "bold_dark",
    roast: "dark",
    notes: ["dark chocolate", "cherry", "walnut"],
    origin: "Brazil and Ethiopia",
    cents: 1800,
    twoPounds: 4200,
  },
  {
    slug: "honduras-marcala",
    name: "Honduras Marcala",
    color: "honey",
    taste: "chocolate_nutty",
    roast: "medium",
    notes: ["honey", "almond", "plum"],
    origin: "Marcala, Honduras",
    cents: 2000,
    readyBags: 4,
  },
  {
    slug: "decaf-peru",
    name: "Decaf Peru",
    color: "sage",
    taste: "chocolate_nutty",
    roast: "medium",
    notes: ["caramel", "apple", "cocoa"],
    origin: "Cajamarca, Peru",
    decaf: true,
    cents: 1900,
  },
];

export interface SampleOrderLine {
  readonly coffee: string;
  readonly size: "12 oz" | "2 lb";
  readonly grind: SampleGrind;
  readonly bags: number;
}
export interface SampleOrder {
  /** "reviewer": each of the people who try the app has this one in their own account, so both apps show the same order. */
  readonly who: string | "reviewer";
  /** yesterday: its bags are on the shelf, or its box waits for a label. today: it is still to be roasted. */
  readonly roasted: "yesterday" | "today";
  readonly get: "pickup" | "shipping";
  readonly lines: readonly SampleOrderLine[];
}
const line = (
  coffee: string,
  grind: SampleGrind = "whole_bean",
  bags = 1,
  size: SampleOrderLine["size"] = "12 oz",
): SampleOrderLine => ({ coffee, grind, bags, size });

/** The orders of every day. */
export const SAMPLE_ORDERS: readonly SampleOrder[] = [
  {
    who: "reviewer",
    roasted: "yesterday",
    get: "pickup",
    lines: [line("ethiopia-guji"), line("honduras-marcala")],
  },
  { who: "Dana Kim", roasted: "yesterday", get: "pickup", lines: [line("ethiopia-guji", "drip")] },
  { who: "Marcus Webb", roasted: "yesterday", get: "pickup", lines: [line("house-espresso", "espresso", 2)] },
  { who: "Grace Hall", roasted: "yesterday", get: "shipping", lines: [line("decaf-peru", "drip")] },
  {
    who: "Elena Ruiz",
    roasted: "today",
    get: "pickup",
    lines: [line("ethiopia-guji", "whole_bean", 1, "2 lb")],
  },
  { who: "Theo Park", roasted: "today", get: "pickup", lines: [line("ethiopia-guji", "drip")] },
  { who: "Priya Nair", roasted: "today", get: "pickup", lines: [line("house-espresso", "whole_bean", 2)] },
  { who: "Sam Ortiz", roasted: "today", get: "pickup", lines: [line("honduras-marcala", "french_press")] },
  {
    who: "Owen Lindt",
    roasted: "today",
    get: "shipping",
    lines: [line("house-espresso", "whole_bean", 1, "2 lb")],
  },
];
