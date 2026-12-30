import { useSyncExternalStore } from "react";

/** A few values that a page and the sheets above it share, for as long as the app runs. */
export function makeShared<T extends object>(first: T) {
  let now = first;
  const listeners = new Set<() => void>();
  const set = (change: Partial<T> | ((now: T) => Partial<T>)): void => {
    now = { ...now, ...(typeof change === "function" ? change(now) : change) };
    for (const tell of listeners) tell();
  };
  return {
    now: (): T => now,
    set,
    reset: (): void => set(first),
    /** For what is no page. Returns how to stop it. */
    listen: (then: () => void): (() => void) => {
      listeners.add(then);
      return () => void listeners.delete(then);
    },
    /** The hook. Its name says so, or the React Compiler takes it for a plain call and remembers the first answer. */
    useNow: (): T =>
      useSyncExternalStore(
        (tell) => {
          listeners.add(tell);
          return () => listeners.delete(tell);
        },
        () => now,
      ),
  };
}
