import { type Home, home } from "@eightblocks/contracts";
import { usePathname } from "expo-router";
import { useAsk } from "../api/query";
import { useHere, useMe } from "./visitor";

export type Live = NonNullable<Home["live"]>;

/** The order that is on its way, for the bar above the tabs. Only somebody who is signed in has one. The page of the orders shows it itself. */
export function useLive(): Live | null {
  const place = usePathname();
  const here = useHere();
  const me = useMe();
  const { data } = useAsk(
    home,
    { query: here ? { market: here.market, near: here.near } : {} },
    { keep: true, when: Boolean(here && me) },
  );
  return me && place !== "/orders" ? (data?.live ?? null) : null;
}
