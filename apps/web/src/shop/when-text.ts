import type { CoffeeCard } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

/** "Roasts Tue, Apr 20" or "Ready, roasted Wed, Apr 14": the most important line of a coffee. */
export const whenText = (c: Pick<CoffeeCard, "ready" | "roast">, today: string): string =>
  c.ready ? `Ready, roasted ${w.day(c.ready, today)}` : c.roast ? `Roasts ${w.day(c.roast.on, today)}` : "";

/** "Logan Square, 0.8 mi" */
export const whereText = (area: string | null, miles: number | null): string =>
  [area, miles === null ? null : w.miles(miles)].filter(Boolean).join(", ");

/** An order-by time on the shop's clock is soon when it is today. */
export const isSoon = (orderBy: string, timeZone: string, today: string): boolean =>
  w.dayAt(orderBy, timeZone) === today;
