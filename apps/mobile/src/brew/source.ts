import { type CoffeeLook, getCoffee, type ShelfBag } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { useHere } from "../me/visitor";
import { useShelf } from "../shelf/use-shelf";
import { type Guide, guidesFor } from "./guides";

/** What is in the grinder: a bag at home, a coffee of a shop, or something that we do not know. */
export interface From {
  readonly bag?: string | undefined;
  readonly shop?: string | undefined;
  readonly coffee?: string | undefined;
}
export interface Source {
  readonly name: string | null;
  readonly look: CoffeeLook | null;
  readonly guides: readonly Guide[];
  readonly bag: ShelfBag | null;
  /** How the last cup was, and whether somebody grinds at home. */
  readonly last: { readonly verdict: "sour" | "right" | "bitter" | null; readonly isWhole: boolean };
  /** We still wait for the recipe of the shop. */
  readonly waits: boolean;
}

export function useBrewSource({ bag: id, shop, coffee }: From): Source {
  const me = useMe();
  const here = useHere();
  const shelf = useShelf();
  const bag = shelf.data?.bags.find((b) => b.id === id) ?? null;
  const page = useAsk(
    getCoffee,
    { params: { shop: shop ?? "", coffee: coffee ?? "" }, query: { near: here?.near } },
    { keep: true, when: Boolean(shop && coffee && !id) },
  );
  const sold = page.data;
  const from = bag ?? (sold ? { recipes: sold.brews, roaster: sold.shop.name } : undefined);
  const name = bag?.name ?? sold?.name;
  return {
    name: name ? w.shortCoffee(name) : null,
    look: bag?.look ?? sold?.look ?? null,
    guides: guidesFor(from),
    bag,
    last: {
      verdict: bag?.brew?.verdict ?? null,
      // Of a bag from somewhere else nobody knows it. Most people who weigh their coffee grind it, too.
      isWhole: !bag?.last || bag.last.grind === "whole_bean",
    },
    waits: id
      ? me !== null && shelf.data === undefined && !shelf.isError
      : Boolean(shop && coffee) && sold === undefined && !page.isError,
  };
}
