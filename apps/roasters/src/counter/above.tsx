import { AboveAll } from "@eightblocks/phone/kit/above";
import { useIsItYou } from "../team/is-it-you";
import { Dark } from "./idle";
import { useRing } from "./ring";
import { useAsleep } from "./touch";

/**
 * What stands above every page and every sheet: a dark screen that nobody touches, above that whoever has just come in, and on one's own phone
 * the question of a tablet.
 */
export function AboveThePages() {
  const isDark = useAsleep();
  const ring = useRing();
  const question = useIsItYou();
  if (!isDark && !ring && !question) return null;
  return (
    <AboveAll isModal={isDark || question !== null}>
      {isDark ? <Dark /> : null}
      {ring}
      {question}
    </AboveAll>
  );
}
