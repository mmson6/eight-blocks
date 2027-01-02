import type { CountSays, NextSays, RoastSays, Turn } from "./turns";

/** What one widget knows: all shops of this person, because each widget can show another one. */
export interface OfShops<Says> {
  readonly shops: Readonly<Record<string, Says>>;
  /** The one that was open last. */
  readonly last: string;
}
/** The four widgets on the home screen. */
export interface Widgets {
  roast(turns: readonly Turn<OfShops<RoastSays>>[]): void;
  shelf(turns: readonly Turn<OfShops<CountSays>>[]): void;
  week(turns: readonly Turn<OfShops<CountSays>>[]): void;
  next(turns: readonly Turn<OfShops<NextSays>>[]): void;
  /** From which shops somebody can choose. */
  shops(all: readonly { readonly slug: string; readonly name: string }[]): void;
}
