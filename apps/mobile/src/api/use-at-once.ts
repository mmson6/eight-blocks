import { useCallback, useRef, useState } from "react";
import { feel } from "../platform/feel";
import { wentWrong } from "./ask";

/**
 * For what counts at once, like a switch. It stands on the screen before the server has it, so nothing may be dropped: a second one,
 * pressed while the first is still on its way, waits for its turn. `undo` shows again what the server has.
 */
export function useAtOnce() {
  const [wrong, setWrong] = useState<string | null>(null);
  const line = useRef<Promise<void>>(Promise.resolve());
  const save = useCallback((work: () => Promise<unknown>, undo?: () => void): void => {
    setWrong(null);
    feel.tick();
    line.current = line.current
      .then(work)
      .then(() => undefined)
      .catch((error: unknown) => {
        feel.no();
        undo?.();
        setWrong(wentWrong(error));
      });
  }, []);
  return { wrong, save };
}
