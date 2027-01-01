import {
  type CoffeeLine,
  type CoffeeSheet,
  getShopCoffee,
  listShopCoffees,
  type SizeOfCoffee,
} from "@eightblocks/contracts";
import { type CoffeeNow, isOnPage } from "@eightblocks/core/live";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import * as w from "@eightblocks/words";
import { useMemo } from "react";
import type { Shade } from "../kit/parts";
import { useShop } from "../shop/shop";
import { coffeeAfter } from "../taps/after";
import { useTaps } from "../taps/queue";

/** Every coffee of the shop, in the order of its page. What was said about them on this device stands in it at once. */
export function useCoffees() {
  const { shop, can } = useShop();
  const taps = useTaps();
  const of = useAsk(listShopCoffees, { params: { shop } }, { keep: true, fresh: 30, when: can.staff });
  const data = useMemo(
    () => of.data && { ...of.data, coffees: of.data.coffees.map((c) => coffeeAfter(c, taps)) },
    [of.data, taps],
  );
  return { ...of, data } as typeof of;
}
/** One of them, with everything that can be changed. */
export function useCoffee(id: string) {
  const { shop } = useShop();
  const taps = useTaps();
  const of = useAsk(getShopCoffee, { params: { shop, id } }, { keep: true, fresh: 30, when: id !== "" });
  const data = useMemo(() => of.data && coffeeAfter(of.data, taps), [of.data, taps]);
  return { ...of, data } as typeof of;
}
export const renewCoffees = (): Promise<unknown> => renew(listShopCoffees, getShopCoffee);
/** Its photo is there, and nobody could cut the bag out of it: it stood on a full counter, for example (rule 41). */
export const bagIsLost = (c: Pick<CoffeeSheet, "photos">): boolean => c.photos[0]?.bagFound === false;

type Sizes = { readonly sizes: readonly Pick<SizeOfCoffee, "ready">[] };
export const readyBags = (c: Sizes): number => c.sizes.reduce((n, s) => n + (s.ready?.bags ?? 0), 0);

/** One that is over for the season stands below the others, unless somebody can still buy a bag that is ready. */
export const isForSale = (c: Sizes & { readonly state: CoffeeNow }): boolean =>
  isOnPage(c.state) && (c.state.is !== "season_over" || readyBags(c) > 0);

/** "$22, $52 for 2 lb" */
export function pricesOf(c: { readonly sizes: readonly SizeOfCoffee[] }): string {
  const [first, ...more] = c.sizes.filter((s) => s.available);
  if (!first) return "No price yet";
  return [w.price(first.cents), ...more.map((s) => `${w.price(s.cents)} for ${s.label}`)].join(", ");
}

interface Pill {
  readonly says: string;
  readonly shade: Shade;
}
const PILLS: Readonly<Record<CoffeeNow["is"], Pill>> = {
  draft: { says: "Draft", shade: "gray" },
  archived: { says: "Archived", shade: "gray" },
  on_sale: { says: "On sale", shade: "gray" },
  out_once: { says: "Sold out", shade: "amber" },
  sold_out: { says: "Sold out", shade: "amber" },
  season_over: { says: "Season over", shade: "gray" },
};
/** In few words, for the button at the end of its line. */
export function pillOf(c: CoffeeLine): Pill {
  const ready = readyBags(c);
  return isOnPage(c.state) && ready > 0 ? { says: `${ready} ready`, shade: "green" } : PILLS[c.state.is];
}

type Here = Parameters<typeof w.standOfCoffee>[0];
type Texts = w.Says<CoffeeNow, [c: Here, today: string], string>;
const alone = (_: unknown, c: Here): string => w.standOfCoffee(c).words;

const STANDS_SO: Texts = {
  draft: alone,
  archived: alone,
  on_sale: ({ next }, _, today) =>
    `On sale. ${next ? `Next roast ${w.onDay(next, today)}` : "No roast is planned"}`,
  out_once: ({ on, back }, _, today) =>
    `Sold out for ${w.onDay(on, today)}${back ? `. Back for ${w.onDay(back, today)}` : ""}`,
  sold_out: (now, c) => (now.part ? alone(now, c) : "Sold out, until you say so"),
  season_over: alone,
};
/** "On sale. Next roast Tuesday." */
export const standsSo = (c: CoffeeLine | CoffeeSheet, today: string): string =>
  `${w.say(STANDS_SO, c.state, c, today)}.`;

const NEXT: Texts = {
  ...STANDS_SO,
  on_sale: ({ next }, _, today) => (next ? `Next roast ${w.onDay(next, today)}` : "No roast is planned"),
  out_once: ({ back }, _, today) => (back ? `Back for ${w.onDay(back, today)}` : "Not in the next roast"),
  sold_out: ({ part }) => (part ? `Until ${w.shortCoffee(part)} is back` : "Until somebody turns it on"),
};
/** "Next roast Tuesday", or since when it is there again. */
export const nextOf = (c: CoffeeLine, today: string): string => w.say(NEXT, c.state, c, today);
