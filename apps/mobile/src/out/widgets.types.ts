import type { CardSays, ShelfSays, Turn } from "./turns";

/** The three widgets on the home screen. */
export interface Widgets {
  pickup(turns: readonly Turn<CardSays>[]): void;
  roast(turns: readonly Turn<CardSays>[]): void;
  shelf(turns: readonly Turn<ShelfSays>[]): void;
}
