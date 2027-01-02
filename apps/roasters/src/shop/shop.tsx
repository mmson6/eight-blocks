import { getWork, type Me, type Work } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { PagesProvider } from "@eightblocks/phone/kit/pages";
import { WhoseIs } from "@eightblocks/phone/kit/whose";
import { useMe } from "@eightblocks/phone/me/me";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import * as w from "@eightblocks/words";
import type { UseQueryResult } from "@tanstack/react-query";
import { createContext, type ReactNode, use, useMemo } from "react";
import { pages, pagesForBooks } from "../sheets";

// Which shop this phone or tablet works for, and what somebody may see there. A person can be on the team of several. A tablet of the shop has
// only one, and works as staff.

export interface AtShop {
  /** Its address: "blue-door". */
  readonly shop: string;
  readonly work: Work;
  /** What whoever looks may do here. A tablet that everybody touches can do what staff can. */
  readonly can: Work["can"];
}

const Here = createContext<AtShop | null>(null);

/** out: nobody is signed in. none: they are on no team. which: on several, and they have not said which one. */
export type Whether = "asking" | "out" | "none" | "which" | "in";

const shopsOf = (me: Me | null | undefined) => me?.shops ?? [];

export function useWhether(): {
  readonly is: Whether;
  readonly me: Me | null | undefined;
  readonly shop: string | null;
} {
  const me = useMe();
  const [chosen] = useKept<string | null>("shop", null);
  const all = shopsOf(me);
  const shop = all.find((s) => s.slug === chosen)?.slug ?? (all.length === 1 ? (all[0]?.slug ?? null) : null);
  if (me === undefined) return { is: "asking", me, shop: null };
  if (me === null) return { is: "out", me, shop: null };
  if (all.length === 0) return { is: "none", me, shop: null };
  return { is: shop ? "in" : "which", me, shop };
}

/** Stands around every page of a shop (kit/pane.tsx). */
export function ShopIsHere({
  shop,
  waits,
  children,
}: {
  readonly shop: string;
  /** What stands there before the first answer. null: nothing. */
  readonly waits: ((asked: UseQueryResult<unknown, Error>) => ReactNode) | null;
  readonly children: ReactNode;
}) {
  const asked = useAsk(getWork, { params: { shop } }, { keep: true, fresh: 60, every: 300 });
  const { data: work } = asked;
  const at = useMemo<AtShop | null>(() => (work ? { shop, work, can: work.can } : null), [shop, work]);
  return at ? (
    <Here value={at}>
      {/* A tablet of a shop belongs to one of them. Whoever is on two teams reads on each page which one it is. */}
      <WhoseIs value={at.work.others ? w.shortShop(at.work.name) : null}>
        <PagesProvider value={at.can.staff ? pages : pagesForBooks}>{children}</PagesProvider>
      </WhoseIs>
    </Here>
  ) : waits ? (
    waits(asked)
  ) : null;
}

export function useShop(): AtShop {
  const at = use(Here);
  if (!at) throw new Error("useShop needs ShopIsHere above it");
  return at;
}
/** The same for what stands above all pages: null while nobody works here yet. */
export const useMaybeShop = (): AtShop | null => use(Here);
