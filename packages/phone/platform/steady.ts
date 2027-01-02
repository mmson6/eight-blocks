import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect, useId } from "react";

/** The screen stays on: nobody unlocks a phone at a counter, or with a kettle in the hand. A phone that refuses goes dark, and nothing breaks. */
export function useAwake(on = true): void {
  const tag = useId();
  useEffect(() => {
    if (!on) return;
    activateKeepAwakeAsync(tag).catch(() => undefined);
    return () => {
      deactivateKeepAwake(tag).catch(() => undefined);
    };
  }, [on, tag]);
}
