import { getToday } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useShop } from "../shop/shop";
import { linesAfter } from "../taps/after";
import { useTaps } from "../taps/queue";

/** What waits in the shop, with everything that was tapped here. It stays on the device, so it opens in a basement, too. */
export function useWork() {
  const { shop } = useShop();
  const taps = useTaps().filter((t) => t.shop === shop);
  const day = useAsk(getToday, { params: { shop } }, { keep: true, fresh: 15 });
  return {
    day,
    taps,
    toSetAside: linesAfter(day.data?.toSetAside ?? [], taps),
    pickups: linesAfter(day.data?.pickups ?? [], taps),
  };
}
