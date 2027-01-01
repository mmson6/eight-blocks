import { makeWorkBase, type WorkPageDeps } from "./work-base";
import { boxPages } from "./work-boxes";
import { oneOrderPage } from "./work-order";
import { orderPages } from "./work-orders";
import { roastPages } from "./work-roast";
import { todayPages } from "./work-today";

/** What the pages of a shop read on a normal day. */
export function makeWorkPages(deps: WorkPageDeps) {
  const base = makeWorkBase(deps);
  return {
    ...todayPages(base),
    ...roastPages(base),
    ...orderPages(base),
    ...oneOrderPage(base),
    ...boxPages(base),
  };
}
