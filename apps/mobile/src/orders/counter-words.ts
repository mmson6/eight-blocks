import type { Here, Order } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

// What the page at the counter says (App C.3 to C.6, C.12, C.13). The words are those of the website (packages/words/src/counter.ts), and two
// states are only here: it is on its way to the shop, and there is no signal.

export const aboutCounter = (o: Order): w.CounterAbout => ({
  shop: o.shop.name,
  note: o.shop.pickupNote,
  name: o.counterName?.says ?? o.pickup?.name ?? "",
  inOtherLetters: o.counterName !== null && o.counterName.says !== null,
  timeZone: o.shop.timeZone,
  today: o.today,
});

/** Nobody can ring for them, and the name is all that the counter needs. */
const SAY_NAME: w.AtCounter = { state: "say_name", opensAt: null, rings: false, isOpen: true, left: 0 };

/** `here`: undefined while the first answer comes, null without a signal. `isRinging`: "I am here" is on its way to the shop. */
export function atTheCounter(o: Order, here: Here | null | undefined, isRinging: boolean): w.CounterWords {
  const about = aboutCounter(o);
  if (isRinging || here === undefined)
    return {
      title: "One moment.",
      line: isRinging ? `${w.shortShop(o.shop.name)} hears it now.` : "We ask the shop.",
      sign: "none",
      mayRing: false,
      mayRingAgain: false,
      mayTake: false,
      mayTakeBack: false,
    };
  return w.counterWords(here ?? SAY_NAME, about);
}
