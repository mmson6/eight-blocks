import type { Pulse } from "@eightblocks/contracts";
import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { useEffect } from "react";
import { beat } from "./pulse";

/** This tablet or phone belongs to the shop, and not to a person. null: it is somebody's own. */
export type OfShop = NonNullable<Pulse["device"]>;

/** What it was the last time, so that it opens at its place also without a signal. */
export function useTablet(): OfShop | null {
  const { pulse } = beat.useNow();
  const device = pulse ? pulse.device : (keptValue<OfShop>("tablet") ?? null);
  useEffect(() => {
    if (pulse) keep("tablet", pulse.device);
  }, [pulse]);
  return device;
}
