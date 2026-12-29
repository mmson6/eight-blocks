import { useStatus } from "@eightblocks/phone/me/me";
import type * as w from "@eightblocks/words";
import { useHere } from "../me/visitor";

/** The rules of the city that somebody has chosen: how long a bag is held, how soon we answer. */
export function usePromises() {
  const status = useStatus();
  const here = useHere();
  const s = status.data;
  const cities = s ? [...s.markets, ...(s.first ? [s.first] : [])] : [];
  const promises: w.Promises | undefined = (cities.find((c) => c.slug === here?.market) ?? cities[0])
    ?.promises;
  return { status, promises, market: here?.market };
}
