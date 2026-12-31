import { getToday, type WorkLine } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useShop } from "../shop/shop";
import { keepAfter, linesAfter } from "../taps/after";
import { useAskedNow } from "../taps/leaves";
import { useTaps } from "../taps/queue";

/** What waits in the shop, with everything that was tapped here. It stays on the device, so it opens in a basement, too. */
export function useWork() {
  const { shop, worksThere } = useShop();
  const taps = useTaps().filter((t) => t.shop === shop);
  const asked = useAskedNow();
  const day = useAsk(getToday, { params: { shop } }, { keep: true, fresh: 15, when: worksThere });
  const lines = (some: readonly WorkLine[]) => linesAfter(some, taps, asked);
  return {
    day,
    taps,
    toSetAside: lines(day.data?.toSetAside ?? []),
    toKeep: keepAfter(day.data?.toKeep ?? [], taps),
    pickups: lines(day.data?.pickups ?? []),
  };
}
