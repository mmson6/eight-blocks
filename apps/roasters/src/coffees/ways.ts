import type { CoffeeSheet } from "@eightblocks/contracts";
import { type CoffeeStep, coffeeSteps } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";

interface Way {
  readonly title: string;
  readonly sub: string;
}
const WAYS: Readonly<Record<CoffeeStep, (c: Pick<CoffeeSheet, "next" | "after">, today: string) => Way>> = {
  on_sale: () => ({ title: "On sale again", sub: "Whoever asked for it hears it at 8:00 am" }),
  out_once: ({ next, after }, today) => ({
    title: `Only for the roast ${next ? w.onDay(next.on, today) : ""}`,
    sub: after
      ? `On sale again for ${w.onDay(after, today)}`
      : "For the roast after that it is there again by itself",
  }),
  sold_out: () => ({
    title: "Until I turn it on again",
    sub: "People can say “Tell me when it is back”",
  }),
  season_over: () => ({
    title: "Over for the season",
    sub: "At the end of your page. People can still ask for it",
  }),
  draft: () => ({ title: "Take it off my page", sub: "Past orders keep it" }),
};
/** What can be said about it now. */
export const waysOf = (c: Pick<CoffeeSheet, "state" | "next" | "after">, leads: boolean, today: string) =>
  coffeeSteps(c.state, leads).map((next) => ({ next, ...WAYS[next](c, today) }));
