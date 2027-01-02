import { keep, useKept } from "@eightblocks/phone/platform/kept-value";
import { useEffect } from "react";
import { useTablet } from "./tablet";

/** The shop for which this device has worked, so that a page can say its name when it is over. */
export interface WasAt {
  readonly slug: string;
  readonly name: string;
  /** null: the phone or the tablet of a person. */
  readonly device: "tablet" | "phone" | null;
}
export const useWasAt = (): WasAt | null => useKept<WasAt | null>("was_at", null)[0];

export function useRemembersWhere(slug: string, name: string): void {
  const device = useTablet()?.kind ?? null;
  useEffect(() => {
    keep("was_at", { slug, name, device } satisfies WasAt);
  }, [slug, name, device]);
}
