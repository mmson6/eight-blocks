"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const WAIT_MS = 250;

/**
 * What somebody types into a search goes into the address a moment after the last letter, so the page can be sent to a
 * friend and found again with the back arrow. `to` makes the address for these words.
 */
export function useTyped(first: string, to: (words: string) => string) {
  const router = useRouter();
  const [typed, setTyped] = useState(first);
  const asked = useRef(first);
  const goTo = useRef(to);
  useEffect(() => {
    goTo.current = to;
  });
  useEffect(() => {
    const words = typed.trim();
    if (words === asked.current) return;
    const wait = setTimeout(() => {
      asked.current = words;
      router.replace(goTo.current(words), { scroll: false });
    }, WAIT_MS);
    // Whoever taps a link right after typing goes there. The search must not call them back.
    const stop = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("a")) clearTimeout(wait);
    };
    document.addEventListener("click", stop, true);
    return () => {
      clearTimeout(wait);
      document.removeEventListener("click", stop, true);
    };
  }, [typed, router]);
  /** The words are gone without a search: somebody chose another list. */
  const clear = () => {
    asked.current = "";
    setTyped("");
  };
  return { typed, setTyped, clear };
}
