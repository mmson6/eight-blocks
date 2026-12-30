import { getRoast } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useHere } from "../shop/here";
import { useOffers } from "../shop/offers";
import { useShop } from "../shop/shop";
import { closingAfter, planAfter } from "../taps/after";
import { dayOf } from "./matters";
import { useWork } from "./work";

/** The day of the shop, put into an order: what is to be done now, and what comes after it. `isStageSmall`: something else is larger. */
export function useDay(isStageSmall = false) {
  const { shop, work } = useShop();
  const here = useHere();
  const { pickup } = useOffers();
  const { day, taps, toSetAside, toKeep, pickups } = useWork();
  const today = day.data;
  const isRoastDay = today?.roast?.on === work.today;
  const { data: plan } = useAsk(
    getRoast,
    { params: { shop, on: work.today } },
    { keep: true, fresh: 15, when: isRoastDay },
  );
  const shown = today
    ? dayOf({
        work,
        today: { ...today, closing: closingAfter(today.closing, taps) },
        here,
        plan: isRoastDay && plan ? planAfter(plan, taps) : null,
        toSetAside,
        toKeep,
        pickups,
        hasDoor: pickup,
        isStageSmall,
      })
    : null;
  return { day, shown };
}
