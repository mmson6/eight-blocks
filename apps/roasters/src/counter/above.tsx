import { AboveAll } from "@eightblocks/phone/kit/above";
import { Dark } from "./idle";
import { useRing } from "./ring";
import { useAsleep } from "./touch";

/** What stands above every page and every sheet: a dark screen that nobody touches, and above that whoever has just come in. */
export function AboveThePages() {
  const isDark = useAsleep();
  const ring = useRing();
  if (!isDark && !ring) return null;
  return (
    <AboveAll isModal={isDark}>
      {isDark ? <Dark /> : null}
      {ring}
    </AboveAll>
  );
}
