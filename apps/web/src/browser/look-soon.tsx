"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const EVERY = 3000;
const TIMES = 20;

/**
 * Something happens within the next seconds, and the page looks by itself until it has. After a minute it stops: then it takes longer, and
 * what stands there says so.
 */
export function LookSoon() {
  const router = useRouter();
  useEffect(() => {
    let left = TIMES;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
      left -= 1;
      if (left === 0) clearInterval(timer);
    }, EVERY);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
