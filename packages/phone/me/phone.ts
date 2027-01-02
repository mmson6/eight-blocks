import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { type MayNotify, mayNotify } from "../platform/notices";

/** Whether the phone lets us, also after somebody has been in its settings. Null: we do not know it yet. */
export function useMayNotify(): readonly [MayNotify | null, () => void] {
  const [may, setMay] = useState<MayNotify | null>(null);
  const look = useCallback(() => void mayNotify().then(setMay), []);
  useEffect(() => {
    look();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => listener.remove();
  }, [look]);
  return [may, look];
}
