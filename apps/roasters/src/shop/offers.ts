import { getShopMenu } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useShop } from "./shop";

/**
 * What a shop does not offer is not there: one that only sends boxes has no shelf, no ring and no count before closing, and one that sends none
 * has no list of boxes. Until we know, everything is there.
 */
export function useOffers(): { readonly pickup: boolean; readonly boxes: boolean } {
  const { shop, work } = useShop();
  const { data } = useAsk(getShopMenu, { params: { shop } }, { keep: true, fresh: 300 });
  return { pickup: data?.pickup ?? true, boxes: (data?.ships ?? true) || work.wholesale.on };
}
