import { type Me, type ShopStatus, shopStatus, whoAmI } from "@eightblocks/contracts";
import { useAsk } from "../api/query";

/** The question itself, for a page that can show nothing before somebody has answered it. */
export const useWho = () => useAsk(whoAmI, {}, { keep: true, fresh: 60 });
/** Who is signed in. `undefined`: we do not know it yet. */
export function useMe(): Me | null | undefined {
  return useWho().data?.me;
}

/** Which cities there are, and what is switched off. */
export const useStatus = () => useAsk(shopStatus, {}, { keep: true, fresh: 300 });

/** What it can do here differs: which ways to sign in, whether orders are stopped. */
export type Status = ShopStatus;
