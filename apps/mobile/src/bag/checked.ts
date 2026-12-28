import { type Bag, type BagWish, lookAtBag } from "@eightblocks/contracts";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ask } from "../api/ask";
import { type BagHere, EMPTY, useBag, withLine, withShop } from "./bag";

/** The bag with today's prices and dates. The server is asked again whenever something in it changes. */
export function useCheckedBag(o: { readonly email?: string | null; readonly usePoints?: boolean } = {}) {
  const wish = useBag();
  return useQuery<Bag, Error>({
    queryKey: [lookAtBag.id, wish, o.email ?? null, o.usePoints ?? false],
    queryFn: () => ask(lookAtBag, { body: asked(wish, o) }),
    enabled: wish.lines.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}
export const asked = (
  wish: BagHere,
  o: { readonly email?: string | null; readonly usePoints?: boolean },
) => ({
  lines: wish.lines.map((l) => ({ ...l })),
  shops: wish.shops.map((s) => ({ ...s })),
  email: o.email ?? null,
  usePoints: o.usePoints ?? false,
});

/** One coffee by itself, however full the bag is: "Buy again", a regular order, a gift. */
export const onlyThis = (wish: BagWish, roasteryId: string, get: "pickup" | "shipping"): BagHere =>
  withShop(withLine(EMPTY, wish), { roasteryId, get, trips: "one" });
export function useOneCoffee(wish: BagWish | null, roasteryId: string, get: "pickup" | "shipping") {
  const one = wish && onlyThis(wish, roasteryId, get);
  return useQuery<Bag, Error>({
    queryKey: [lookAtBag.id, "one", one],
    queryFn: () => ask(lookAtBag, { body: asked(one ?? EMPTY, {}) }),
    enabled: one !== null,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}
