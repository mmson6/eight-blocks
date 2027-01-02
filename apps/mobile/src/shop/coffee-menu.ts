import type { CoffeeCard } from "@eightblocks/contracts";
import { useGo } from "@eightblocks/phone/kit/go";
import type { MenuItem } from "@eightblocks/phone/kit/menu";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { shareCoffee } from "./share";

/** What one can do with a coffee without opening it. */
export function useCoffeeMenu(): (c: CoffeeCard) => readonly MenuItem[] {
  const go = useGo();
  return (c) => [
    {
      name: `Add to bag, ${w.price(c.priceCents)}`,
      icon: "bag",
      run: () => go(paths.options(c.shop.slug, c.slug)),
    },
    { name: "Tell me before it roasts", icon: "bell", run: () => go(paths.hear(c.shop.slug)) },
    {
      name: "Share",
      icon: "share",
      run: () => void shareCoffee({ shop: c.shop.slug, coffee: c.slug, name: c.name, by: c.shop.name }),
    },
  ];
}
