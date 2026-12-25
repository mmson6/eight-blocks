"use client";

import { ApiError } from "@hereabouts/contracts";
import { Text } from "@hereabouts/ui";
import { type ReactNode, useState } from "react";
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

export const Wrong = ({ children }: { readonly children: ReactNode }) =>
  children ? (
    <Text as="p" tone="error" role="alert">
      {children}
    </Text>
  ) : null;
