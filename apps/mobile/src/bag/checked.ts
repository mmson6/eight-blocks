import { type Bag, lookAtBag } from "@eightblocks/contracts";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ask } from "../api/ask";
import { type BagHere, useBag } from "./bag";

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
