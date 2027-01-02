import type { BagWish, CoffeePage } from "@eightblocks/contracts";
import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { useCallback, useSyncExternalStore } from "react";
import { changeBag, withLine } from "./bag";

type Size = CoffeePage["sizes"][number];
export type From = "shelf" | "roast";

/** What somebody chose so far for one coffee. The page and the sheet above it change the same. */
interface Chosen {
  readonly sizeId?: string;
  readonly grind?: string;
  readonly quantity?: number;
  readonly from?: From;
}
const chosen = new Map<string, Chosen>();
const listeners = new Set<() => void>();
const NOTHING: Chosen = {};

export interface Picked {
  readonly size: Size | undefined;
  readonly from: From;
  readonly grind: string;
  readonly quantity: number;
  readonly day: string | null;
  readonly totalCents: number;
}

/** What it is in the end: a size that exists, a grind that this size has, and a bag from the shelf only if there is one. */
export function picked(coffee: Pick<CoffeePage, "sizes" | "roast">, c: Chosen, usual?: string): Picked {
  const size =
    coffee.sizes.find((s) => s.variantId === c.sizeId) ??
    coffee.sizes.find((s) => s.ready !== null) ??
    coffee.sizes[0];
  const wants = c.grind ?? usual ?? "whole_bean";
  const grind = size?.grinds.includes(wants) ? wants : (size?.grinds[0] ?? "whole_bean");
  const from: From = size?.ready && ((c.from ?? "shelf") === "shelf" || !size.fromRoast) ? "shelf" : "roast";
  const quantity = c.quantity ?? 1;
  return {
    size,
    from,
    grind,
    quantity,
    day: from === "shelf" ? (size?.ready ?? null) : (coffee.roast?.on ?? null),
    totalCents: (size?.priceCents ?? 0) * quantity,
  };
}

export const asWish = (p: Picked): BagWish | null =>
  p.size
    ? {
        variantId: p.size.variantId,
        grind: p.grind as BagWish["grind"],
        quantity: p.quantity,
        from: p.from,
        saw: { priceCents: p.size.priceCents, day: p.day },
      }
    : null;

export function usePick(coffee: Pick<CoffeePage, "id" | "sizes" | "roast"> | undefined) {
  const id = coffee?.id ?? "";
  const now = useSyncExternalStore(
    useCallback((tell: () => void) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    }, []),
    () => chosen.get(id) ?? NOTHING,
  );
  const pick = picked(coffee ?? { sizes: [], roast: null }, now, keptValue<string>("grind"));
  const change = (next: Chosen) => {
    // Whoever has a grinder at home has it for every coffee.
    if (next.grind) keep("grind", next.grind);
    chosen.set(id, { ...now, ...next });
    for (const tell of listeners) tell();
  };
  const putInBag = () => {
    const wish = asWish(pick);
    if (!wish) return;
    changeBag((bag) => withLine(bag, wish));
    chosen.set(id, { ...now, quantity: 1 });
    for (const tell of listeners) tell();
  };
  return { ...pick, change, putInBag };
}
