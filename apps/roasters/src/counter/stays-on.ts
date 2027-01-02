import { makeShared } from "@eightblocks/phone/api/shared";
import { useIsFocused } from "expo-router";
import { useEffect, useId, useRef } from "react";
import type { NextThing } from "./dark";

/** On a phone some pages keep the screen on, because both hands are busy there. `next`: what is still to be read when it is dark. */
const page = makeShared<{ readonly of: string | null; readonly next: NextThing | null }>({
  of: null,
  next: null,
});
export function usePageStaysOn(): { readonly isOn: boolean; readonly next: NextThing | null } {
  const { of, next } = page.useNow();
  return { isOn: of !== null, next };
}

/** This page stays on: whoever weighs, packs or counts does not unlock a phone in between. */
export function useStaysOn(next: NextThing | null, when = true): void {
  const isOpen = useIsFocused() && when;
  const of = useId();
  const says = JSON.stringify(next);
  const latest = useRef(next);
  latest.current = next;
  // biome-ignore lint/correctness/useExhaustiveDependencies: it is a new object each time, and only its words count
  useEffect(() => {
    if (isOpen) page.set({ of, next: latest.current });
  }, [isOpen, of, says]);
  useEffect(() => {
    if (!isOpen) return;
    // The page that comes next may have been faster.
    return () => page.set((now) => (now.of === of ? { of: null, next: null } : {}));
  }, [isOpen, of]);
}
