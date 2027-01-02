import { useState, useSyncExternalStore } from "react";
import { keep, keptValue } from "./kept-value";

interface Typed {
  readonly value: unknown;
  readonly at: number;
}
const LONG = 12 * 3_600_000;
/** A letter is written down a moment later, so that nobody types against the memory of the phone. */
const SOON = 400;

const fresh = (all: Readonly<Record<string, Typed>>): Readonly<Record<string, Typed>> =>
  Object.fromEntries(Object.entries(all).filter(([, t]) => Date.now() - t.at < LONG));
let all = fresh(keptValue<Record<string, Typed>>("typed") ?? {});
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
/** `atOnce`: it is sent. If the app is closed in the next moment, it must not stand there again. */
function change(next: Readonly<Record<string, Typed>>, atOnce = false): void {
  all = next;
  clearTimeout(timer);
  const write = () => keep("typed", Object.keys(all).length > 0 ? all : null);
  if (atOnce) write();
  else timer = setTimeout(write, SOON);
  for (const tell of listeners) tell();
}
const without = (key: string) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== key));

/**
 * What somebody has typed on a page and not sent. It is there again when the page comes back: after a call, in a window that got smaller, on a
 * phone that was unfolded, and also after the system has closed the app in between. `key`: the page and what it is about. Setting it to what it
 * began with forgets it, and so does `sent`.
 */
export function useTyped<T>(
  key: string,
  start: T,
): readonly [value: T, set: (next: T) => void, sent: () => void] {
  const [value, setValue] = useState<T>(() => (key in fresh(all) ? (all[key]?.value as T) : start));
  const forget = () => {
    if (key in all) change(without(key), true);
  };
  const set = (next: T) => {
    if (next === start) forget();
    else change({ ...all, [key]: { value: next, at: Date.now() } });
    setValue(next);
  };
  return [value, set, forget];
}

/** The pages on which something waits, the newest first, by the keys of `useTyped`. */
export function useUnfinished(): readonly string[] {
  const now = useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    () => all,
  );
  return Object.entries(now)
    .sort(([, a], [, b]) => b.at - a.at)
    .map(([key]) => key);
}
/** Another shop, or somebody else at the same device. */
export const forgetTyped = (): void => change({}, true);
/** Somebody has finished it, perhaps on another page: nothing whose key begins like this waits anymore. */
export function forgetTypedAt(start: string): void {
  const rest = Object.fromEntries(Object.entries(all).filter(([key]) => !key.startsWith(start)));
  if (Object.keys(rest).length < Object.keys(all).length) change(rest, true);
}
