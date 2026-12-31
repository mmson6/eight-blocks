import {
  getGreen,
  getGreenCount,
  getGreenHere,
  getRoast,
  getShopCoffee,
  getShopOrder,
  getShopProblem,
  getStickers,
  getToday,
  getWork,
  listBoxes,
  listShopCoffees,
  listShopNotes,
  listShopOrders,
  listShopProblems,
} from "@eightblocks/contracts";
import { queries, renew } from "@eightblocks/phone/api/query";

/** When the lists were asked the last time, by the clock of this device. */
let renewedAt = Date.now();
const OLD = 5 * 60_000;
/**
 * A tablet stands there all day, and in the last hour perhaps nothing happens. Its lists get old all the same: the mail has come, an hour that was
 * promised is over.
 */
export function renewWhatIsOld(): Promise<unknown> {
  if (Date.now() - renewedAt < OLD) return Promise.resolve();
  renewedAt = Date.now();
  return renew(getToday, listBoxes);
}

/** Something in the shop has changed, here or on another device: every list of the work is asked anew. */
export function renewWork(): Promise<unknown> {
  renewedAt = Date.now();
  return renew(
    getToday,
    listShopOrders,
    getShopOrder,
    getRoast,
    getStickers,
    listBoxes,
    getWork,
    listShopCoffees,
    getShopCoffee,
    getGreen,
    getGreenCount,
    getGreenHere,
    listShopNotes,
    listShopProblems,
    getShopProblem,
  );
}

/** Somebody comes back from a page of the website, and there everything can change. */
export const renewAll = (): Promise<unknown> => queries.invalidateQueries();
