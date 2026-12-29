import { useEffect, useState } from "react";

/** Draws the page again after so many milliseconds, for a clock that runs on it. null: nothing runs. */
export function useNow(every: number | null): void {
  const [, turn] = useState(0);
  useEffect(() => {
    if (every === null) return;
    const timer = setInterval(() => turn((n) => n + 1), every);
    return () => clearInterval(timer);
  }, [every]);
}
