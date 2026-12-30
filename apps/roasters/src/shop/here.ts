import type { Waiting } from "@eightblocks/contracts";
import { useMemo } from "react";
import { hereAfter } from "../taps/after";
import { useTaps } from "../taps/queue";
import { beat } from "./pulse";

const NOBODY: readonly Waiting[] = [];
/** Who stands at the counter or at the door, as far as this device knows. Whoever came first stands first. */
export function useHere(): readonly Waiting[] {
  const here = beat.useNow().pulse?.here ?? NOBODY;
  const taps = useTaps();
  return useMemo(() => hereAfter(here, taps), [here, taps]);
}
