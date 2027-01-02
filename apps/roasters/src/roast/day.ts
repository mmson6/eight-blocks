import { getRoast, sortRoast } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { troubleOf } from "@eightblocks/phone/kit/loaded";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo } from "react";
import { serverNow } from "../shop/server-clock";
import { useShop } from "../shop/shop";
import { planAfter } from "../taps/after";
import { useWork } from "../today/work";
import type { Unit } from "./plan";

/** The day that somebody has chosen in the tab Roast, and when. null: the roast that comes next, or the one of today. */
const chosen = makeShared<{ readonly on: string | null; readonly at: number }>({ on: null, at: 0 });
export const chooseDay = (on: string | null): void => chosen.set({ on, at: serverNow() });

/** One roast with everything that was tapped on this device. */
export function useRoast(on: string) {
  const { shop, work } = useShop();
  const { taps } = useWork();
  const of = useAsk(getRoast, { params: { shop, on } }, { keep: true, fresh: 15 });
  const plan = useMemo(
    () => (of.data ? planAfter(of.data, taps, work.timeZone) : undefined),
    [of.data, taps, work.timeZone],
  );
  return { of, plan };
}
/** The roast that the tab shows: the chosen one, or what is to be roasted now, or the next one. "/roast?on=2027-04-22" chooses. */
export function useRoastOfTab() {
  const { on: asked } = useLocalSearchParams<{ on?: string }>();
  useEffect(() => {
    if (asked) chooseDay(asked);
  }, [asked]);
  const { on, at } = chosen.useNow();
  const { work } = useShop();
  const { day } = useWork();
  // A tablet runs for weeks. Whoever looked at Thursday on Tuesday wants to see the roast of today on Friday.
  const isOfToday = w.dayAt(new Date(at), work.timeZone) === work.today;
  const asks = (isOfToday ? on : null) ?? day.data?.roast?.on ?? "next";
  const roast = useRoast(asks);
  // A colleague has moved this roast to another day, or it is one of their other shop.
  const isGone = asks === on && roast.of.error !== null && troubleOf(roast.of.error) === "gone";
  useEffect(() => {
    if (isGone) chooseDay(null);
  }, [isGone]);
  return roast;
}

/** In which unit the scale beside the roaster weighs. This device keeps it. */
export const useUnit = () => useKept<Unit>("unit", "lb");

/** The order in which the shop roasts. It stays for the next roast, and every device shows it. */
export function useSort() {
  const { shop } = useShop();
  return async (products: readonly string[]) => {
    await ask(sortRoast, { params: { shop }, body: { products: [...products] } });
    await renew(getRoast);
  };
}
