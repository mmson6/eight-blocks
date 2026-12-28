import { useCallback, useSyncExternalStore } from "react";
import { kept } from "./kept";

/** Every name under which something stays on the phone, so two never take the same. */
export type KeptKey =
  | "area"
  | "ask_to_pay"
  | "bag"
  | "brew_settings"
  | "brewing"
  | "first_opened"
  | "grind"
  | "invite"
  | "lock_app"
  | "look"
  | "low_bags"
  | "notices_asked"
  | "searches"
  | "seen_notices"
  | "taste"
  | "tell_mistakes"
  | "vibration"
  | "was_in"
  | "welcomed"
  | "answers";

const read = new Map<string, unknown>();
const listeners = new Map<string, Set<() => void>>();

/** What somebody typed into an old version may have another shape. Then it is as if there were nothing. */
function parsed(text: string | null): unknown {
  if (text === null) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function keptValue<T>(key: KeptKey): T | undefined {
  if (!read.has(key)) read.set(key, parsed(kept.get(key)));
  return read.get(key) as T | undefined;
}

export function keep<T>(key: KeptKey, value: T | null): void {
  read.set(key, value ?? undefined);
  if (value === null) kept.remove(key);
  else kept.set(key, JSON.stringify(value));
  for (const tell of listeners.get(key) ?? []) tell();
}

/** Reads a value that stays, and hears when another screen changes it. */
export function useKept<T>(key: KeptKey, first: T): readonly [T, (value: T | null) => void] {
  const subscribe = useCallback(
    (tell: () => void) => {
      const all = listeners.get(key) ?? new Set();
      listeners.set(key, all.add(tell));
      return () => all.delete(tell);
    },
    [key],
  );
  const value = useSyncExternalStore(subscribe, () => keptValue<T>(key));
  const set = useCallback((next: T | null) => keep(key, next), [key]);
  return [value ?? first, set];
}
