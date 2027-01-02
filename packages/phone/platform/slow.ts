import { useEffect, useState } from "react";

/** The same value a moment later, so that not every letter asks the server. */
export function useSlow<T>(value: T, ms = 200): T {
  const [slow, setSlow] = useState(value);
  useEffect(() => {
    const wait = setTimeout(() => setSlow(value), ms);
    return () => clearTimeout(wait);
  }, [value, ms]);
  return slow;
}
