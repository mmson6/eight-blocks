import type { FlavorFamily } from "./publish";

/** The colors on which a coffee can stand in the app. What each one looks like stands in the app (docs/DESIGN.md). */
export const COFFEE_COLORS = [
  "raspberry",
  "currant",
  "plum",
  "rust",
  "peach",
  "blossom",
  "mango",
  "honey",
  "straw",
  "lemon",
  "lime",
  "sage",
  "caramel",
  "hazelnut",
  "cinnamon",
  "cocoa",
  "chocolate",
  "smoke",
] as const;
export type CoffeeColor = (typeof COFFEE_COLORS)[number];

/** Fruit and sweets have a color of their own. The first word that fits counts, so "dark chocolate" stands before "chocolate". */
const TASTES_LIKE: readonly (readonly [CoffeeColor, readonly string[]])[] = [
  ["raspberry", ["raspberry", "strawberry", "red fruit", "cranberry", "watermelon", "hibiscus", "red berr"]],
  ["currant", ["blackcurrant", "black currant", "currant", "cherry", "blackberry", "wine", "pomegranate"]],
  ["plum", ["plum", "blueberry", "prune", "raisin", "fig", "date", "acai", "grape jam", "purple grape"]],
  ["lemon", ["lemon", "yuzu", "grapefruit", "bergamot", "citrus"]],
  ["lime", ["lime", "green apple", "kiwi", "gooseberry", "white grape", "green grape", "melon", "pear"]],
  ["peach", ["peach", "nectarine", "apricot", "lychee", "guava"]],
  [
    "mango",
    ["orange", "tangerine", "mandarin", "clementine", "mango", "papaya", "pineapple", "passion", "tropical"],
  ],
  ["rust", ["red apple", "apple", "baked fruit", "stewed fruit"]],
  ["chocolate", ["dark chocolate", "baker", "bittersweet", "espresso", "cacao nib"]],
  ["cocoa", ["chocolate", "cocoa", "cacao", "brownie", "fudge"]],
  [
    "caramel",
    [
      "caramel",
      "toffee",
      "butterscotch",
      "brown sugar",
      "cane sugar",
      "molasses",
      "maple",
      "panela",
      "praline",
    ],
  ],
  ["honey", ["honey", "nectar", "syrup"]],
  ["straw", ["vanilla", "cream", "malt", "biscuit", "graham", "marshmallow", "shortbread", "butter"]],
  ["hazelnut", ["hazelnut", "pecan", "walnut", "almond", "peanut", "cashew", "macadamia", "nut", "nougat"]],
];
/** A flower or a tea gives the color only when nothing else does: "jasmine, peach, black tea" is a peach. */
const SMELLS_LIKE: typeof TASTES_LIKE = [
  ["blossom", ["jasmine", "rose", "lavender", "blossom", "honeysuckle", "floral", "flower", "violet"]],
  ["cinnamon", ["cinnamon", "clove", "spice", "nutmeg", "cardamom", "cedar", "ginger", "pepper"]],
  ["smoke", ["smoke", "smoky", "tobacco", "charcoal", "roasty", "leather"]],
  ["rust", ["tea", "herb"]],
];
const BY_FAMILY: Readonly<Record<FlavorFamily, CoffeeColor>> = {
  fruity_bright: "peach",
  chocolate_nutty: "hazelnut",
  bold_dark: "chocolate",
};

const colorIn = (list: typeof TASTES_LIKE, note: string): CoffeeColor | undefined =>
  list.find(([, words]) => words.some((w) => note.includes(w)))?.[0];

/**
 * The color of a coffee is what it tastes of: the first of its notes that has a color. A decaf is always sage, so that nobody takes the
 * wrong bag in the evening. The shop can choose another one.
 */
export function colorOf(coffee: {
  readonly chosen: CoffeeColor | null;
  readonly decaf: boolean;
  readonly notes: readonly string[];
  readonly taste: FlavorFamily | null;
}): CoffeeColor {
  if (coffee.chosen) return coffee.chosen;
  if (coffee.decaf) return "sage";
  const notes = coffee.notes.map((n) => n.toLowerCase());
  for (const list of [TASTES_LIKE, SMELLS_LIKE]) {
    for (const note of notes) {
      const color = colorIn(list, note);
      if (color) return color;
    }
  }
  return coffee.taste ? BY_FAMILY[coffee.taste] : "straw";
}
