import { type Me, type ShopStatus, shopStatus, whoAmI } from "@eightblocks/contracts";
import { useAsk } from "../api/query";
import { useKept } from "../platform/kept-value";

/** Where somebody is, as far as they told us: a neighborhood, never a position. It stays on this phone. */
export interface Area {
  readonly market: string;
  readonly slug: string;
  readonly name: string;
  readonly zip?: string;
}
export const useArea = () => useKept<Area | null>("area", null);

/** Who is signed in. `undefined`: we do not know it yet. */
export function useMe(): Me | null | undefined {
  return useAsk(whoAmI, {}, { keep: true, fresh: 60 }).data?.me;
}

/** Which cities there are, and what is switched off. */
export const useStatus = () => useAsk(shopStatus, {}, { keep: true, fresh: 300 });

export interface Here {
  readonly market: string;
  readonly near: string | undefined;
}
/** What every call about the shop wants to know: the city that somebody chose, or our first one, and their neighborhood. */
export function useHere(): Here | null {
  const [area] = useArea();
  const { data } = useStatus();
  const known = data ? [...data.markets, ...(data.first ? [data.first] : [])] : [];
  const market = known.find((m) => m.slug === area?.market)?.slug ?? known[0]?.slug ?? area?.market;
  if (!market) return null;
  return { market, near: area?.market === market ? area.slug : undefined };
}

/** What it can do here differs: which ways to sign in, whether orders are stopped. */
export type Status = ShopStatus;
