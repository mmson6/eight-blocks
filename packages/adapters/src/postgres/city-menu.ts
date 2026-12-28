import type { Clock, MenuCoffee } from "@eightblocks/core";
import type { Scoped } from "./actor";
import { loadMenu } from "./menu";

/**
 * What all shops of a city sell now. It is the same for everybody, and nearly every public page asks for all of it, so it is
 * kept for some seconds (decisions/0028). What somebody is about to buy is never read from here: the page of a coffee, the page
 * of a shop, the bag and the checkout read their own coffees anew.
 */
export function makeCityMenu({ clock, seconds }: { readonly clock: Clock; readonly seconds: number }) {
  const kept = new Map<
    string,
    { readonly since: number; readonly menu: Promise<readonly MenuCoffee[]>; until: number }
  >();

  return async (trx: Scoped, marketId: string): Promise<readonly MenuCoffee[]> => {
    const now = clock.now();
    if (seconds === 0) return loadMenu(trx, now, { marketId });
    const at = now.getTime();
    const before = kept.get(marketId);
    if (before && at >= before.since && at < before.until) {
      // Another call is reading it, or has. If its line to the database broke, that is not our trouble.
      const menu = await before.menu.catch(() => null);
      if (menu) return menu;
    }
    const mine = {
      since: at,
      until: at + seconds * 1000,
      menu: loadMenu(trx, now, { marketId }),
    };
    kept.set(marketId, mine);
    try {
      const menu = await mine.menu;
      // A roast that closes in these seconds is not offered any longer than its minute.
      for (const { roasts } of menu)
        for (const { orderBy } of roasts) mine.until = Math.min(mine.until, orderBy.getTime());
      return menu;
    } catch (error) {
      if (kept.get(marketId) === mine) kept.delete(marketId);
      throw error;
    }
  };
}
