import { getToday, listShopNotes } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { beat } from "./pulse";
import { useShop } from "./shop";

export interface Marks {
  readonly index?: number;
  /** So many people stand at the counter or at the door. */
  readonly orders: number;
  /** A button of the roast was forgotten. */
  readonly roast: number;
  readonly coffees?: number;
  readonly numbers?: number;
  /** Something has happened that nobody has looked at here. */
  readonly news: boolean;
}

export function useMarks(): Marks {
  const { shop, worksThere } = useShop();
  const { pulse } = beat.useNow();
  const { data: today } = useAsk(getToday, { params: { shop } }, { keep: true, when: worksThere });
  const { data } = useAsk(listShopNotes, { params: { shop } }, { keep: true });
  const [seen] = useKept<string | null>("seen_note", null);
  const newest = data?.notes[0];
  return {
    orders: pulse?.here.length ?? 0,
    roast: today?.late.some((o) => o.what === "roast") ? 1 : 0,
    news: newest !== undefined && newest.id !== seen,
  };
}
