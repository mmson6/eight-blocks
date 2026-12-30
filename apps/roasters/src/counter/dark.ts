import type { RoastPlan } from "@eightblocks/contracts";
import { fieldOf } from "@eightblocks/phone/look/colors";
import * as w from "@eightblocks/words";
import { batchCount, inRoasterNow, nextBatch, toWeigh, type Unit } from "../roast/plan";

// What stays on a dark screen (docs/DESIGN.md, "The app for roasteries"; roasters 12.6 and 12.18). Between two batches nobody touches the
// tablet beside the roaster for a quarter of an hour, and still everybody reads from it what to weigh next.

/** The next thing for somebody with both hands full, as large as it gets. */
export interface NextThing {
  /** The color of the coffee. */
  readonly color: string | null;
  readonly name: string;
  /** "4.9", or "Dana K." */
  readonly big: string;
  readonly unit?: string;
  /** A blend: what goes in of each coffee. It stands in the place of `big`. */
  readonly parts?: readonly { readonly name: string; readonly amount: string }[];
  /** Up to three small ones below it. */
  readonly says: readonly { readonly title: string; readonly sub: string }[];
}

/** null: nothing is left to weigh, so the usual dark page comes back. */
export function nextWeight(plan: RoastPlan, unit: Unit): NextThing | null {
  const next = nextBatch(plan, unit);
  if (!next) return null;
  const { coffee: c, each, of } = next.now;
  const [inside] = inRoasterNow(plan);
  const { done, of: all } = batchCount(plan);
  const isBlend = c.madeOf.length > 1;
  return {
    color: c.look.color,
    name: c.name,
    big: toWeigh(each, unit),
    unit,
    ...(isBlend
      ? {
          parts: c.madeOf.map((p) => ({ name: p.name, amount: toWeigh((each * p.shareBps) / 10_000, unit) })),
        }
      : {}),
    says: [
      { title: of > 1 ? `Batch ${next.number} of ${of}` : "One batch", sub: "weigh it next" },
      ...(inside
        ? [
            {
              title:
                inside.now.coffee.id === c.id && of > 1
                  ? `Batch ${inside.batch.number}`
                  : w.shortCoffee(inside.now.coffee.name),
              sub: "is in the roaster",
            },
          ]
        : []),
      { title: `${done} of ${all}`, sub: all === 1 ? "batch done" : "batches done" },
    ],
  };
}

const channel = (n: number): number => {
  const c = n / 255;
  return c <= 0.039_28 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
/** How bright a color is, as the rules for the web count it: 0 is black. */
const brightness = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16);
  return 0.2126 * channel(n >> 16) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
};
/** The color of a coffee on black. Some are too dark for it, as that of an espresso: then it is white. */
export function onBlack(color: string | null): string {
  if (color === null) return WHITE;
  const { field } = fieldOf(color);
  return (brightness(field) + 0.05) / 0.05 >= 4.5 ? field : WHITE;
}
export const WHITE = "#EDEBE6";
export const QUIET = "#9A9892";

/**
 * Some screens keep a trace of what never moves. So everything moves a little, once a minute, and comes back after three quarters of an hour.
 */
export function nudge(minute: number, most: number): { readonly x: number; readonly y: number } {
  const [steps, rows] = [9, 5];
  return {
    x: ((minute % steps) / (steps - 1)) * most,
    y: ((Math.floor(minute / steps) % rows) / (rows - 1)) * most,
  };
}
