import * as Brightness from "expo-brightness";
import { useEffect } from "react";
import { AppState } from "react-native";
import { isIphone } from "../look/os";

/**
 * A camera reads a code best from a bright screen. When the code is gone it is as bright as before, also when somebody only goes to another
 * app: an iPhone would stay bright until it is locked, and an Android phone would no longer follow the light around it.
 */
export function useBright(): void {
  useEffect(() => {
    let before: number | null = null;
    const up = async () => {
      if (before !== null) return;
      before = await Brightness.getBrightnessAsync();
      await Brightness.setBrightnessAsync(1);
    };
    const back = async () => {
      if (before === null) return;
      const was = before;
      before = null;
      await (isIphone ? Brightness.setBrightnessAsync(was) : Brightness.restoreSystemBrightnessAsync());
    };
    // One after the other, however fast somebody comes and goes.
    let line: Promise<unknown> = Promise.resolve();
    const next = (work: () => Promise<void>) => {
      line = line.then(work).catch(() => undefined);
    };
    next(up);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") next(up);
      else if (state === "background") next(back);
    });
    return () => {
      listener.remove();
      next(back);
    };
  }, []);
}
