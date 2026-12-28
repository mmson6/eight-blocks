import * as Brightness from "expo-brightness";
import { useEffect } from "react";

/** A camera reads a code best from a bright screen. Afterwards it is as bright as before. */
export function useBright(): void {
  useEffect(() => {
    let before: number | null = null;
    let gone = false;
    void (async () => {
      const now = await Brightness.getBrightnessAsync();
      if (gone) return;
      before = now;
      await Brightness.setBrightnessAsync(1);
    })().catch(() => undefined);
    return () => {
      gone = true;
      if (before !== null) void Brightness.setBrightnessAsync(before).catch(() => undefined);
    };
  }, []);
}
