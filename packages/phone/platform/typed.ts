import { useState } from "react";

const LONG = 30 * 60_000;
const kept = new Map<string, { readonly value: unknown; readonly at: number }>();

/**
 * What somebody has typed on a page. It stays for half an hour when the page goes away and comes back: a window that gets small, a phone that is
 * unfolded, a tap on the wrong thing. `key`: the page and what it is about. Setting it to what it began with forgets it, and so does `sent`.
 */
export function useTyped<T>(
  key: string,
  start: T,
): readonly [value: T, set: (next: T) => void, sent: () => void] {
  const [value, setValue] = useState<T>(() => {
    const was = kept.get(key);
    return was && Date.now() - was.at < LONG ? (was.value as T) : start;
  });
  const set = (next: T) => {
    if (next === start) kept.delete(key);
    else kept.set(key, { value: next, at: Date.now() });
    setValue(next);
  };
  return [value, set, () => void kept.delete(key)];
}
/** Another shop, or somebody else at the same device. */
export const forgetTyped = (): void => kept.clear();
