import type { CoffeeSheet } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

export type Next = "once" | "sold_out" | "season_over" | "draft" | "on_sale";
export interface Way {
  readonly next: Next;
  readonly title: string;
  readonly sub: string;
}
/** What can be said about it now. Staff says "sold out" and "on sale", and whoever leads the shop the rest. */
export function waysOf(
  c: Pick<CoffeeSheet, "saleState" | "next" | "after" | "without">,
  o: { readonly leads: boolean; readonly today: string },
): readonly Way[] {
  const isOff = c.saleState !== "on_sale";
  const ways: Way[] = [];
  if (isOff)
    ways.push({
      next: "on_sale",
      title: "On sale again",
      sub: "Whoever asked for it hears it at 8:00 am",
    });
  if (!isOff && c.next && c.without === null)
    ways.push({
      next: "once",
      title: `Only for the roast ${w.onDay(c.next.on, o.today)}`,
      sub: c.after
        ? `On sale again for ${w.onDay(c.after, o.today)}`
        : "For the roast after that it is there again by itself",
    });
  if (c.saleState !== "sold_out")
    ways.push({
      next: "sold_out",
      title: "Until I turn it on again",
      sub: "People can say “Tell me when it is back”",
    });
  if (o.leads && c.saleState !== "season_over")
    ways.push({
      next: "season_over",
      title: "Over for the season",
      sub: "At the end of your page. People can still ask for it",
    });
  if (o.leads) ways.push({ next: "draft", title: "Take it off my page", sub: "Past orders keep it" });
  return ways;
}

/**
 * For which roast it is there again. Our server no longer counts the one that it is left out of among its next roasts, and as long as the tap still
 * waits on this device that one is the next.
 */
export const backOn = (c: Pick<CoffeeSheet, "next" | "after" | "without">): string | null =>
  [c.next?.on, c.after].find((on) => on && c.without && on > c.without) ?? null;
