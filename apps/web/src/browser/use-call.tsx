"use client";

import { ApiError } from "@eightblocks/contracts";
import { Text } from "@eightblocks/ui";
import { type ReactNode, useRef, useState } from "react";
import { wentWrong } from "./api";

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
 * Runs one call at a time and says what went wrong. Each press has a key, and the server does one key once. When the answer got lost,
 * the next press has the same key again: it gets that answer, and nobody pays, refunds or orders twice.
 */
export function useCall() {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const lost = useRef<string | null>(null);
  async function run(work: (key: string) => Promise<void>, says?: (error: ApiError) => string | null) {
    if (busy) return;
    setBusy(true);
    setWrong("");
    const before = lost.current;
    let key = before ?? crypto.randomUUID();
    lost.current = null;
    try {
      try {
        await work(key);
      } catch (error) {
        // They have changed something since, so this is another wish.
        if (!before || !isAnotherWish(error)) throw error;
        key = crypto.randomUUID();
        await work(key);
      }
    } catch (error) {
      if (isOpen(error)) lost.current = key;
      setWrong((error instanceof ApiError && says?.(error)) || wentWrong(error));
      setBusy(false);
      return;
    }
    setBusy(false);
  }
  return { busy, wrong, setWrong, run };
}

/**
 * For what counts at once, like a switch. It stands on the screen before the server has it, so nothing may be dropped: a second one,
 * pressed while the first is still on its way, waits for its turn. `undo` shows again what the server has.
 */
export function useAtOnce() {
  const [wrong, setWrong] = useState("");
  const line = useRef<Promise<void>>(Promise.resolve());
  const save = (work: () => Promise<void>, undo: () => void): void => {
    setWrong("");
    line.current = line.current.then(work).catch((error: unknown) => {
      undo();
      setWrong(wentWrong(error));
    });
  };
  return { wrong, save };
}

export const Wrong = ({ children }: { readonly children: ReactNode }) =>
  children ? (
    <Text as="p" tone="error" role="alert">
      {children}
    </Text>
  ) : null;
