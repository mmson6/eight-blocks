import { isBrowser } from "@eightblocks/phone/look/os";
import * as Updates from "expo-updates";
import { useEffect } from "react";
import { untouchedFor } from "../counter/touch";
import { isAnythingUnsent } from "../taps/leaves";
import { hasTaps } from "../taps/queue";
import { beat } from "./pulse";

// A phone takes a new version of these pages whenever somebody opens the app. The tablet of a shop is never closed. So it looks by itself, at night,
// and never while something waits on it for a signal.

const HOUR = 60 * 60_000;
const HALF_AN_HOUR = 30 * 60_000;

/** The shop is closed, nobody has touched it for half an hour, and everything is sent. */
const isFree = (): boolean =>
  beat.now().pulse?.isOpen === false && untouchedFor() > HALF_AN_HOUR && !hasTaps() && !isAnythingUnsent();

async function look(): Promise<void> {
  if (!isFree() || !(await Updates.checkForUpdateAsync()).isAvailable) return;
  await Updates.fetchUpdateAsync();
  // Somebody has come in the meantime. Then it takes it tomorrow.
  if (isFree()) await Updates.reloadAsync();
}

export function useNewVersion(isShops: boolean): void {
  useEffect(() => {
    if (!isShops || isBrowser || !Updates.isEnabled) return;
    const timer = setInterval(() => void look().catch(() => undefined), HOUR);
    return () => clearInterval(timer);
  }, [isShops]);
}
