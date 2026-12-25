import type { PlainDate } from "../shared/plain-date";

// "I do not like how it tastes" (Web 3.24, 3.30). A tip comes once, before the refund, and never costs the refund.
// docs/PROBLEMS.md, part 2, holds the table.

export type Off = "too_sour" | "too_bitter" | "too_light" | "too_dark" | "tasted_old";
export const OFF: readonly Off[] = ["too_sour", "too_bitter", "too_light", "too_dark", "tasted_old"];

export type Tip =
  | "grind_finer"
  | "hotter_water"
  | "wait"
  | "grind_coarser"
  | "cooler_water"
  | "stop_in_time"
  | "more_coffee"
  | "one_step_finer";

export interface BagToBrew {
  /** It came ground, so nobody can grind it finer. */
  readonly ground: boolean;
  readonly today: PlainDate;
  /** Its first good day. null: the shop does not say. */
  readonly bestFrom: PlainDate | null;
}

/** Only what can be done with this bag. Empty: straight to the refund. */
export function tipsFor(off: Off, bag: BagToBrew): readonly Tip[] {
  const beans = !bag.ground;
  switch (off) {
    case "too_sour":
      return [
        ...(beans ? (["grind_finer"] as const) : []),
        "hotter_water",
        ...(bag.bestFrom !== null && bag.today < bag.bestFrom ? (["wait"] as const) : []),
      ];
    case "too_bitter":
      return [...(beans ? (["grind_coarser"] as const) : []), "cooler_water", "stop_in_time"];
    case "too_light":
      return ["more_coffee", ...(beans ? (["one_step_finer"] as const) : [])];
    // A dark roast stays dark. And "old" is no taste: it goes on as "burnt or stale".
    case "too_dark":
    case "tasted_old":
      return [];
  }
}

/** The flavor families of the catalog that we show after the refund, from their roasters. */
export const TASTE_INSTEAD: Readonly<
  Record<Exclude<Off, "tasted_old">, readonly ("fruity_bright" | "chocolate_nutty" | "bold_dark")[]>
> = {
  too_sour: ["chocolate_nutty"],
  too_bitter: ["fruity_bright"],
  too_light: ["bold_dark", "chocolate_nutty"],
  too_dark: ["fruity_bright"],
};
