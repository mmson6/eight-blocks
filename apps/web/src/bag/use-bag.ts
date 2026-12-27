"use client";

import { useCallback, useSyncExternalStore } from "react";
import { YEAR } from "../place/cookie";
import { BAG_COOKIE, type BagInBrowser, readBag, writeBag } from "./cookie";

const HAPPENED = "eightblocks:bag";

const rawNow = (): string => {
  const found = document.cookie.split("; ").find((c) => c.startsWith(`${BAG_COOKIE}=`));
  return found?.slice(BAG_COOKIE.length + 1) ?? "";
};
const listen = (tell: () => void) => {
  window.addEventListener(HAPPENED, tell);
  // Another tab may have changed it.
  window.addEventListener("focus", tell);
  return () => {
    window.removeEventListener(HAPPENED, tell);
    window.removeEventListener("focus", tell);
  };
};

export function saveBag(bag: BagInBrowser): void {
  const empty = bag.lines.length === 0;
  // biome-ignore lint/suspicious/noDocumentCookie: the server reads it too, so the first look of a page is right
  document.cookie = `${BAG_COOKIE}=${empty ? "" : encodeURIComponent(writeBag(bag))}; path=/; max-age=${
    empty ? 0 : YEAR
  }; samesite=lax`;
  window.dispatchEvent(new Event(HAPPENED));
}

export const bagNow = (): BagInBrowser => readBag(rawNow());

/** The bag of this browser. `first` is what the server read, so nothing jumps when the page wakes up. */
export function useBag(
  first: string,
): readonly [BagInBrowser, (change: (bag: BagInBrowser) => BagInBrowser) => void] {
  const raw = useSyncExternalStore(listen, rawNow, () => first);
  const change = useCallback((next: (bag: BagInBrowser) => BagInBrowser) => saveBag(next(bagNow())), []);
  return [readBag(raw), change];
}
