import type { Point } from "../area/miles";

export interface Pin {
  readonly slug: string;
  readonly name: string;
  readonly at: Point;
  /** "Tue", "Tomorrow": the next roast of somebody who takes orders here. null: only a small ring. */
  readonly label: string | null;
}
export interface MapProps {
  readonly pins: readonly Pin[];
  /** The middle of somebody's neighborhood, never where they stand. */
  readonly here?: Point | null;
  readonly center: Point;
  /** So many miles from the left edge to the right one. */
  readonly miles: number;
  readonly picked?: string | null;
  readonly onPick?: (slug: string | null) => void;
  /** So much of the map lies under a panel. */
  readonly below?: number;
  /** One word in the middle of the map, where there are no pins. */
  readonly label?: string;
}
