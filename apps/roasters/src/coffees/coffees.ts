import {
  type CoffeeLine,
  type CoffeeSheet,
  getShopCoffee,
  listShopCoffees,
  type SizeOfCoffee,
} from "@eightblocks/contracts";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import * as w from "@eightblocks/words";
import { useMemo } from "react";
import type { Shade } from "../kit/parts";
import { useShop } from "../shop/shop";
import { coffeeAfter } from "../taps/after";
import { useTaps } from "../taps/queue";
import { backOn } from "./ways";

/** Every coffee of the shop, in the order of its page. What was said about them on this device stands in it at once. */
export function useCoffees() {
  const { shop, worksThere } = useShop();
  const taps = useTaps();
  const of = useAsk(listShopCoffees, { params: { shop } }, { keep: true, fresh: 30, when: worksThere });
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

/** Whether customers can order it at all. A set and one that is over for the season stand below the others. */
export const isForSale = (c: Pick<CoffeeLine, "status" | "saleState">): boolean =>
  c.status === "published" && c.saleState !== "season_over";

export const readyBags = (c: { readonly sizes: readonly Pick<SizeOfCoffee, "ready">[] }): number =>
  c.sizes.reduce((n, s) => n + (s.ready?.bags ?? 0), 0);

/** "$22, $52 for 2 lb" */
export function pricesOf(c: { readonly sizes: readonly SizeOfCoffee[] }): string {
  const [first, ...more] = c.sizes.filter((s) => s.available);
  if (!first) return "No price yet";
  return [w.price(first.cents), ...more.map((s) => `${w.price(s.cents)} for ${s.label}`)].join(", ");
}

/** In few words, for the button at the end of its line. */
export function pillOf(c: CoffeeLine): { readonly says: string; readonly shade: Shade } {
  if (c.status !== "published") return { says: w.standOfCoffee(c).words.split(",")[0] ?? "", shade: "gray" };
  if (c.saleState === "season_over") return { says: "Season over", shade: "gray" };
  const ready = readyBags(c);
  if (c.saleState === "sold_out" || c.without)
    return ready > 0 ? { says: `${ready} ready`, shade: "green" } : { says: "Sold out", shade: "amber" };
  return ready > 0 ? { says: `${ready} ready`, shade: "green" } : { says: "On sale", shade: "gray" };
}

/** "On sale. Next roast Tuesday" */
export function standsSo(c: CoffeeLine | CoffeeSheet, today: string): string {
  if (c.status !== "published" || c.saleState === "season_over") return `${w.standOfCoffee(c).words}.`;
  if (c.saleState === "sold_out") return "Sold out, until you say so.";
  const back = backOn(c);
  if (c.without)
    return `Sold out for ${w.onDay(c.without, today)}.${back ? ` Back for ${w.onDay(back, today)}.` : ""}`;
  return c.next ? `On sale. Next roast ${w.onDay(c.next.on, today)}.` : "On sale. No roast is planned.";
}

/** "Next roast Tuesday", or since when it is there again. */
export function nextOf(c: CoffeeLine, today: string): string {
  if (c.status !== "published" || c.saleState === "season_over") return w.standOfCoffee(c).words;
  if (c.saleState === "sold_out") return "Until somebody turns it on";
  const back = backOn(c);
  if (c.without) return back ? `Back for ${w.onDay(back, today)}` : "Not in the next roast";
  return c.next ? `Next roast ${w.onDay(c.next.on, today)}` : "No roast is planned";
}
