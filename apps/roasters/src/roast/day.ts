import { getRoast, sortRoast } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { keptValue, useKept } from "@eightblocks/phone/platform/kept-value";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo } from "react";
import { useShop } from "../shop/shop";
import { planAfter } from "../taps/after";
import { useWork } from "../today/work";
import type { Unit } from "./plan";

/** The day that somebody has chosen in the tab Roast. null: the roast that comes next, or the one of today. */
const chosen = makeShared<{ on: string | null }>({ on: null });
export const chooseDay = (on: string | null): void => chosen.set({ on });

/** One roast with everything that was tapped on this device. */
export function useRoast(on: string) {
  const { shop } = useShop();
  const { taps } = useWork();
  const of = useAsk(getRoast, { params: { shop, on } }, { keep: true, fresh: 15 });
  const plan = useMemo(() => (of.data ? planAfter(of.data, taps) : undefined), [of.data, taps]);
  return { of, plan };
}
/** The roast that the tab shows: the chosen one, or what is to be roasted now, or the next one. "/roast?on=2027-04-22" chooses. */
export function useRoastOfTab() {
  const { on: asked } = useLocalSearchParams<{ on?: string }>();
  useEffect(() => {
    if (asked) chooseDay(asked);
  }, [asked]);
  const { on } = chosen.useNow();
  const { day } = useWork();
  return useRoast(on ?? day.data?.roast?.on ?? "next");
}

/** In which unit the scale beside the roaster weighs. This device keeps it. */
export const useUnit = () => useKept<Unit>("unit", "lb");
export const unitNow = (): Unit => keptValue<Unit>("unit") ?? "lb";

/** The order in which the shop roasts. It stays for the next roast, and every device shows it. */
export function useSort() {
  const { shop } = useShop();
  return async (products: readonly string[]) => {
    await ask(sortRoast, { params: { shop }, body: { products: [...products] } });
    await renew(getRoast);
  };
}
