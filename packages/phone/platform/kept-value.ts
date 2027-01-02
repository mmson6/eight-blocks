import { useCallback, useSyncExternalStore } from "react";
import { kept } from "./kept";

/** Every name under which something stays on the phone, so two never take the same. Each app adds its own (`src/kept-names.ts`). */
export interface KeptNames {
  readonly answers: true;
  readonly first_opened: true;
  readonly lock_app: true;
  readonly look: true;
  readonly notices_asked: true;
  /** What closed the app the last time (api/mistakes.ts). */
  readonly stopped: true;
  readonly tell_mistakes: true;
  /** What somebody has typed and not sent (typed.ts). */
  readonly typed: true;
  readonly vibration: true;
  readonly was_in: true;
}
export type KeptKey = keyof KeptNames;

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

/** false: the phone has no room left. Then the value counts only until the app is closed. */
export function keep<T>(key: KeptKey, value: T | null): boolean {
  read.set(key, value ?? undefined);
  let isWritten = true;
  try {
    if (value === null) kept.remove(key);
    else kept.set(key, JSON.stringify(value));
  } catch {
    isWritten = false;
  }
  for (const tell of listeners.get(key) ?? []) tell();
  return isWritten;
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
