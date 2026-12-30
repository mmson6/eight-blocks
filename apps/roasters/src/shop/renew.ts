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

/** Something in the shop has changed, here or on another device: every list of the work is asked anew. */
export const renewWork = (): Promise<unknown> =>
  renew(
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

/** Somebody comes back from a page of the website, and there everything can change. */
export const renewAll = (): Promise<unknown> => queries.invalidateQueries();
