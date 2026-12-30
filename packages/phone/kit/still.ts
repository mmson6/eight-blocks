import { useEffect, useRef } from "react";
import { isBrowser } from "../look/os";

// Somebody else has come in, and the page is another one. The finger was already on its way to the button that stood there before. So for half a
// second no tap counts. The same goes for a wet finger that taps twice, if the next button appears where the last one was.

const HALF_A_SECOND = 500;
let until = 0;

export const holdStill = (): void => {
  until = Date.now() + HALF_A_SECOND;
};
/** Somebody may set the clock of the phone back in between. Then it is not still for an hour. */
export const isStill = (): boolean => {
  const left = until - Date.now();
  return left > 0 && left <= HALF_A_SECOND;
};

/** What stands here is another thing now, and nobody has touched it. `key`: what it is about. null: it is still on its way. */
export function useHoldsStill(key: string | null): void {
  const was = useRef(key);
  useEffect(() => {
    if (key === null || was.current === key) return;
    if (was.current !== null) holdStill();
    was.current = key;
  }, [key]);
}

/** So many taps came in such a moment, and did not count. */
let missed = 0;
export const missTap = (): void => {
  missed++;
};

// A test is faster than any finger, and has to wait for it. If the page changes in the very moment of its tap, it taps again, as people do.
if (isBrowser && typeof window !== "undefined") Object.assign(window, { isStill, missedTaps: () => missed });
