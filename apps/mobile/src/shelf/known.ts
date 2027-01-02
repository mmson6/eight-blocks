import { type CoffeeLook, listCoffees, listNotes } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { useMe } from "@eightblocks/phone/me/me";
import { useQuery } from "@tanstack/react-query";
import { useHere } from "../me/visitor";
import type { Known } from "./label";

export interface KnownCoffee extends Known {
  readonly look: CoffeeLook;
}

const A_PAGE = 60;
const MOST_PAGES = 6;

/** Every coffee that is on sale here, and what somebody had before: one of them is probably in front of the camera. */
export function useKnownCoffees(): readonly KnownCoffee[] {
  const here = useHere();
  const me = useMe();
  const { data: sold = [] } = useQuery({
    queryKey: ["known coffees", here?.market],
    enabled: Boolean(here),
    staleTime: 600_000,
    queryFn: async (): Promise<readonly KnownCoffee[]> => {
      const all: KnownCoffee[] = [];
      for (let page = 0; page < MOST_PAGES && here; page++) {
        const { coffees, total } = await ask(listCoffees, {
          query: { market: here.market, from: page * A_PAGE, count: A_PAGE },
        });
        all.push(...coffees.map((c) => ({ id: c.id, name: c.name, shop: c.shop.name, look: c.look })));
        if (all.length >= total || coffees.length === 0) break;
      }
      return all;
    },
  });
  const notes = useAsk(listNotes, {}, { keep: true, when: Boolean(me) });
  const had = (notes.data?.coffees ?? []).filter((n) => !sold.some((c) => c.id === n.coffeeId));
  return [...sold, ...had.map((n) => ({ id: n.coffeeId, name: n.name, shop: n.shop, look: n.look }))];
}
