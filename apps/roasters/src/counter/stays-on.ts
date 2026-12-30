import { makeShared } from "@eightblocks/phone/api/shared";
import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";
import type { NextThing } from "./dark";

/** On a phone some pages keep the screen on, because both hands are busy there. `next`: what is still to be read when it is dark. */
const page = makeShared<{ readonly isOn: boolean; readonly next: NextThing | null }>({
  isOn: false,
  next: null,
});
export const usePageStaysOn = () => page.useNow();

/** This page stays on: whoever weighs, packs or counts does not unlock a phone in between. */
export function useStaysOn(next: NextThing | null): void {
  const isOpen = useIsFocused();
  const says = JSON.stringify(next);
  const latest = useRef(next);
  latest.current = next;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what it says is new with each drawing, and only its words count
  useEffect(() => {
    if (!isOpen) return;
    page.set({ isOn: true, next: latest.current });
  }, [isOpen, says]);
  useEffect(() => {
    if (!isOpen) return;
    return () => page.set({ isOn: false, next: null });
  }, [isOpen]);
}
