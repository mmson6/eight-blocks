import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect } from "react";

const NAME = "brew";
/** The screen stays on: nobody unlocks a phone with a kettle in the hand. */
export function useAwake(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    activateKeepAwakeAsync(NAME).catch(() => undefined);
    return () => {
      deactivateKeepAwake(NAME).catch(() => undefined);
    };
  }, [on]);
}
