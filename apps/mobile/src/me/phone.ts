import { dropPhone, keepPhone } from "@eightblocks/contracts";
import { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";
import { ask } from "../api/ask";
import { askForNotices, type MayNotify, mayNotify, phoneAddress } from "../platform/notices";

/**
 * This phone shows our notices from now on, or it does not let us. Our server hears it each time the app opens, so it knows which phones
 * are in use, and everything else comes by email. "ask": somebody pressed a button that says so, and the phone may ask its question.
 */
export async function registerPhone(how: "ask" | "quietly"): Promise<MayNotify> {
  const may = how === "ask" ? await askForNotices() : await mayNotify();
  const address = may === "yes" ? await phoneAddress() : null;
  if (address) await ask(keepPhone, { body: address });
  // Also a phone that let us once and does not any more. Otherwise a message would go there, and nobody would see it.
  else if (may !== "yes") await ask(dropPhone, {});
  return may;
}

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
