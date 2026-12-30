import { makeShared } from "@eightblocks/phone/api/shared";
import { useEffect } from "react";
import { AppState } from "react-native";
import { APP_VERSION, type HowItIs, howItIs } from "../platform/how-it-is";
import { askPulse, tabletSays } from "./pulse";

// How the tablet of a shop is. It says so with each question to our server, and whoever leads the shop hears it when nobody could hear a ring
// (roasters 8.4, 12.8).

const now = makeShared<{ readonly how: HowItIs | null }>({ how: null });
export const useHowItIs = (): HowItIs | null => now.useNow().how;

/** So quiet that nobody hears it from the machine. */
const TOO_QUIET = 0.15;
export const canRing = (how: HowItIs): boolean => how.volume >= TOO_QUIET;

const say = (how: HowItIs, isBehind: boolean): void =>
  tabletSays({
    battery: how.battery,
    isCharging: how.isCharging,
    version: APP_VERSION,
    canRing: canRing(how),
    soundGoesTo: how.goesTo,
    isBehind,
  });

const EVERY_MS = 60_000;
/** Looks once a minute. `shop`: this one belongs to a shop, so it also says it. */
export function useTabletState(shop: string | null): void {
  useEffect(() => {
    let isOver = false;
    const look = async () => {
      const how = await howItIs().catch(() => null);
      if (isOver || !how) return;
      now.set({ how });
      if (shop) say(how, false);
    };
    void look();
    const timer = setInterval(() => void look(), EVERY_MS);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void look();
      // The register fills the whole screen now, or the screen is off. From here on a ring comes as a notice.
      if (state !== "background" || !shop) return;
      const { how } = now.now();
      if (how) say(how, true);
      void askPulse(shop);
    });
    return () => {
      isOver = true;
      clearInterval(timer);
      listener.remove();
      tabletSays(null);
    };
  }, [shop]);
}
