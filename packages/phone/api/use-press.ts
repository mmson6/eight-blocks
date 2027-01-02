import { useCallback, useRef, useState } from "react";
import { say } from "../kit/say";
import { feel } from "../platform/feel";
import { ApiError, newKey, wentWrong } from "./ask";

/** Nobody answered, or the server broke in the middle of it, or it is still at work: it may be done, and it may not. */
const isOpen = (error: unknown): boolean =>
  !(error instanceof ApiError) ||
  error.status === 0 ||
  error.status >= 500 ||
  error.details.why === "still_working";
/** The same key with something else in it. */
const isAnotherWish = (error: unknown): boolean =>
  error instanceof ApiError && error.code === "invalid_request" && error.details.field === "idempotency-key";

/**
 * What a button does: once at a time, and if it does not work, in words. A screen gives its own words for the answers that it expects, and
 * null for all others. Each press has a key, and the server does one key once. When the answer got lost, the next press has the same key
 * again: it gets that answer, and nothing is refunded or ordered twice.
 *
 * `aloud`: a button with no room for words beside it, like "Follow". Then a short word says it.
 */
export function usePress({ aloud = false }: { readonly aloud?: boolean } = {}) {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const running = useRef(false);
  const lost = useRef<string | null>(null);
  const run = useCallback(
    async (
      work: (key: string) => Promise<unknown>,
      says?: (error: ApiError) => string | null,
    ): Promise<boolean> => {
      if (running.current) return false;
      running.current = true;
      setBusy(true);
      setWrong(null);
      const before = lost.current;
      let key = before ?? newKey();
      lost.current = null;
      try {
        try {
          await work(key);
        } catch (error) {
          // They have changed something since, so this is another wish.
          if (!before || !isAnotherWish(error)) throw error;
          key = newKey();
          await work(key);
        }
        return true;
      } catch (error) {
        if (isOpen(error)) lost.current = key;
        feel.no();
        const words = (error instanceof ApiError ? says?.(error) : null) ?? wentWrong(error);
        if (aloud) say(words);
        else setWrong(words);
        return false;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [aloud],
  );
  return { busy, wrong, run, say: setWrong, clear: useCallback(() => setWrong(null), []) };
}
