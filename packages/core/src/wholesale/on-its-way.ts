import { addDays, nextWorkday, type PlainDate } from "../shared/plain-date";

// How five pounds get to a business: the roaster brings them, a box brings them, or somebody fetches them.

export type GetsThere = "delivery" | "shipping" | "pickup";

export interface Ways {
  /** The roaster brings it itself, so far away at most. Null: it brings nothing. */
  readonly deliversMiles: number | null;
  readonly ships: boolean;
  readonly pickup: boolean;
}

/** The first of the three that works. `miles` null: nobody knows where the business is on the map. */
export function wayTo(ways: Ways, miles: number | null): GetsThere | null {
  if (ways.deliversMiles !== null && miles !== null && miles <= ways.deliversMiles) return "delivery";
  if (ways.ships) return "shipping";
  return ways.pickup ? "pickup" : null;
}

/** A box leaves on the roast day, a van on the next workday, and who fetches it can come from the pickup day on. */
export function goesOutOn(
  way: GetsThere,
  roast: { readonly roastOn: PlainDate; readonly leavesOn: PlainDate; readonly pickupOn: PlainDate },
): PlainDate {
  if (way === "delivery") return nextWorkday(addDays(roast.roastOn, 1));
  return way === "shipping" ? roast.leavesOn : roast.pickupOn;
}
