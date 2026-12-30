import { keep, keptValue, useKept } from "@eightblocks/phone/platform/kept-value";
import type { Brewing } from "./clock";

/** The brew that runs. It stays on the phone, so that a closed app does not lose the second it was at. */
export const brewingNow = (): Brewing | undefined => keptValue<Brewing>("brewing");
export const keepBrewing = (b: Brewing | null): void => void keep("brewing", b);
export const useKeptBrew = (): Brewing | null => useKept<Brewing | null>("brewing", null)[0];
