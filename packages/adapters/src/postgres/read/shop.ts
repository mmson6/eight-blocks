import { makeShopBase, type ReadShopDeps } from "./shop-base";
import { coffeePages } from "./shop-coffee";
import { homePages } from "./shop-home";
import { placePages } from "./shop-places";
import { roasterPages } from "./shop-roasters";

export type { ReadShopDeps } from "./shop-base";

/** Every page on which somebody looks for coffee. */
export function makeShopPages(deps: ReadShopDeps) {
  const base = makeShopBase(deps);
  return { ...homePages(base), ...coffeePages(base), ...roasterPages(base), ...placePages(base) };
}
