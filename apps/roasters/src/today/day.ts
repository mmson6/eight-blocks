import { getRoast } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useNow } from "../kit/clock";
import { useHere } from "../shop/here";
import { useOffers } from "../shop/offers";
import { serverNow } from "../shop/server-clock";
import { useShop } from "../shop/shop";
import { closingAfter, planAfter } from "../taps/after";
import { dayOf } from "./matters";
import { useWork } from "./work";

const HALF_A_MINUTE = 30_000;
/** The day of the shop, put into an order: what is to be done now, and what comes after it. `isStageSmall`: something else is larger. */
export function useDay(isStageSmall = false) {
  const { shop, work } = useShop();
  const here = useHere();
  const { pickup } = useOffers();
  const { day, taps, toSetAside, toKeep, pickups } = useWork();
  const today = day.data;
  // Ten minutes before closing it is time for the count, also if nothing has happened for an hour and nobody asks our server.
  useNow(HALF_A_MINUTE);
  const isRoastDay = today?.roast?.on === work.today;
  const { data: plan } = useAsk(
    getRoast,
    { params: { shop, on: work.today } },
    { keep: true, fresh: 15, when: isRoastDay },
  );
  const shown = today
    ? dayOf({
        work,
        today: {
          ...today,
          now: new Date(serverNow()).toISOString(),
          closing: closingAfter(today.closing, taps),
        },
        here,
        plan: isRoastDay && plan ? planAfter(plan, taps, work.timeZone) : null,
        toSetAside,
        toKeep,
        pickups,
        hasDoor: pickup,
        isStageSmall,
      })
    : null;
  return { day, shown };
}
