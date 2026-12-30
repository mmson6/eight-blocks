import { makeShared } from "@eightblocks/phone/api/shared";
import { useEffect } from "react";
import { Keyboard } from "react-native";

// When somebody has touched this screen the last time. After two minutes a tablet of the shop turns dark (roasters 12.6).

let last = Date.now();
const asleep = makeShared({ is: false });
const listeners = new Set<() => void>();
export const DARK_AFTER_MS = 120_000;
/** Whoever writes to a customer touches the keys, and those are not ours. */
const WHILE_WRITING_MS = 600_000;

/** Every touch comes by here, wherever it lands. */
export function touched(): void {
  last = Date.now();
  for (const tell of listeners) tell();
}
export const untouchedFor = (): number => Date.now() - last;
export function onTouch(tell: () => void): () => void {
  listeners.add(tell);
  return () => listeners.delete(tell);
}
export const useAsleep = (): boolean => asleep.useNow().is;
export const isAsleep = (): boolean => asleep.now().is;
/** The first touch only wakes it up, so a wet cloth hands nothing over. */
export function wake(): void {
  touched();
  asleep.set({ is: false });
}
/** Looks every few seconds whether it is time. `on`: this screen turns dark at all. */
export function useTurnsDark(on: boolean): void {
  useEffect(() => {
    if (!on) {
      asleep.set({ is: false });
      return;
    }
    touched();
    const timer = setInterval(() => {
      const is = untouchedFor() >= (Keyboard.isVisible() ? WHILE_WRITING_MS : DARK_AFTER_MS);
      if (is !== asleep.now().is) asleep.set({ is });
    }, 2000);
    return () => {
      clearInterval(timer);
      asleep.set({ is: false });
    };
  }, [on]);
}
