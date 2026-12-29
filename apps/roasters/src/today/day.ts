import { getRoast, getToday } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { beat } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { linesAfter, planAfter } from "../taps/after";
import { useTaps } from "../taps/queue";
import { dayOf } from "./matters";

/** The day of the shop with everything that was tapped here. It stays on the device, so it opens in a basement, too. */
export function useDay() {
  const { shop, work } = useShop();
  const taps = useTaps();
  const { pulse } = beat.useNow();
  const day = useAsk(getToday, { params: { shop } }, { keep: true, fresh: 15 });
  const today = day.data;
  const isRoastDay = today?.roast?.on === work.today;
  const { data: plan } = useAsk(
    getRoast,
    { params: { shop, on: work.today } },
    { keep: true, fresh: 15, when: isRoastDay },
  );
  const mine = taps.filter((t) => t.shop === shop);
  const shown = today
    ? dayOf({
        work,
        today,
        here: pulse?.here ?? [],
        plan: isRoastDay && plan ? planAfter(plan, mine) : null,
        toSetAside: linesAfter(today.toSetAside, mine),
        pickups: linesAfter(today.pickups, mine),
      })
    : null;
  return { day, shown };
}
