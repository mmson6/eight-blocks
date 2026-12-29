import { type Me, type ShopStatus, shopStatus, whoAmI } from "@eightblocks/contracts";
import { useAsk } from "../api/query";

/** Who is signed in. `undefined`: we do not know it yet. */
export function useMe(): Me | null | undefined {
  return useAsk(whoAmI, {}, { keep: true, fresh: 60 }).data?.me;
}

/** Which cities there are, and what is switched off. */
export const useStatus = () => useAsk(shopStatus, {}, { keep: true, fresh: 300 });

/** What it can do here differs: which ways to sign in, whether orders are stopped. */
export type Status = ShopStatus;
