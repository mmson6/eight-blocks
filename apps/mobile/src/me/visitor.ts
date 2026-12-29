import { useStatus } from "@eightblocks/phone/me/me";
import { useKept } from "@eightblocks/phone/platform/kept-value";

/** Where somebody is, as far as they told us: a neighborhood, never a position. It stays on this phone. */
export interface Area {
  readonly market: string;
  readonly slug: string;
  readonly name: string;
  readonly zip?: string;
}
export const useArea = () => useKept<Area | null>("area", null);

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
