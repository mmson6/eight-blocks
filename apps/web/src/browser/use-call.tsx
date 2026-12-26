"use client";

import { ApiError } from "@hereabouts/contracts";
import { Text } from "@hereabouts/ui";
import { type ReactNode, useRef, useState } from "react";
import { wentWrong } from "./api";

/** Runs one call at a time and says what went wrong. A key goes with every call that moves money. */
export function useCall() {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  async function run(work: (key: string) => Promise<void>, says?: (error: ApiError) => string | null) {
    if (busy) return;
    setBusy(true);
    setWrong("");
    try {
      await work(crypto.randomUUID());
    } catch (error) {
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
