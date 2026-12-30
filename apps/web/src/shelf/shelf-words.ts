// What a coffee needs and how it stands says packages/words, for the app as well. Here is what only the website shows.
export {
  COFFEE_NEEDS as MISSING,
  COFFEE_NEEDS_SHORT as MISSING_SHORT,
  COFFEE_WARNINGS as WARNING,
  centsInField as inField,
  centsTyped as centsFrom,
  daysShort,
  gramsTyped as gramsFrom,
  mainSize,
  standOfCoffee as standOf,
} from "@eightblocks/words";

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
