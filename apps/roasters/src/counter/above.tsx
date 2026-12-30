import { AboveAll } from "@eightblocks/phone/kit/above";
import { useDownPage } from "../shop/down";
import { useOldVersion } from "../shop/old-version";
import { useLeavesBar } from "../taps/leaves-bar";
import { useMissedTap } from "../taps/missed";
import { useIsItYou } from "../team/is-it-you";
import { Dark } from "./idle";
import { useRing } from "./ring";
import { useAsleep } from "./touch";

/**
 * What stands above every page and every sheet: a dark screen that nobody touches, or one page that somebody has to read (we are down, two people
 * have handed over one bag, a tablet asks whether it is you). Whoever has just come in stands above all of it. Only "Undo" stands above that as
 * well, because its seconds run. A new version has time until nothing else wants this place.
 */
export function AboveThePages() {
  const isDark = useAsleep();
  const ring = useRing();
  const undo = useLeavesBar(ring.isLine);
  const old = useOldVersion();
  const [question, down, missed] = [useIsItYou(), useDownPage(), useMissedTap()];
  const page = question ?? down ?? missed;
  if (!isDark && !ring.page && !page && !old && !undo) return null;
  return (
    <AboveAll isModal={isDark || page !== null}>
      {isDark ? <Dark /> : null}
      {page ?? (undo ? null : old)}
      {ring.page}
      {undo}
    </AboveAll>
  );
}
