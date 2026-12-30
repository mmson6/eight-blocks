import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";
import { isBrowser, isIphone } from "../look/os";

/** The back button of an Android device. `handle` hears it before any page does, and says whether it was for it. */
export function useBackButton(handle: () => boolean, on = true): void {
  const now = useRef(handle);
  now.current = handle;
  useEffect(() => {
    // An iPhone has no such button, and a browser has its own.
    if (!on || isBrowser || isIphone) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => now.current());
    return () => listener.remove();
  }, [on]);
}
