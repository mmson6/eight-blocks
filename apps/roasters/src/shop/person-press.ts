import type { ApiError } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { useGo } from "@eightblocks/phone/kit/go";
import { useCallback } from "react";
import { paths } from "../paths";

/**
 * For what only a person can do, and not a tablet that everybody touches. On such a tablet the page "It is me" opens first, and the same button
 * works after that.
 */
export function usePersonPress() {
  const press = usePress();
  const go = useGo();
  const run = useCallback(
    (work: (key: string) => Promise<unknown>, says?: (error: ApiError) => string | null) =>
      press.run(work, (error) => {
        if (error.code !== "its_me_needed") return says?.(error) ?? null;
        go(paths.itsMe);
        return "Say first who you are. Then press it once more.";
      }),
    [press.run, go],
  );
  return { ...press, run };
}
