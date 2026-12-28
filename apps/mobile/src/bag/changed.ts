import type { Bag, BagLine } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { shortCoffee } from "../shop/words";
import type { BagHere } from "./bag";

export interface Change {
  readonly title: string;
  readonly text: string;
  /** It goes on with something else, right here. */
  readonly takes?: string;
  /** The page of the coffee knows more. */
  readonly looks?: string;
}

/** One sentence and at most one button for each thing that is different (docs/WORDS.md, part 3). */
export function changeSays(l: BagLine, today: string): Change | null {
  const name = shortCoffee(l.name) || "A coffee";
  const shop = l.seller ? w.shortShop(l.seller.name) : "The roaster";
  switch (l.problem) {
    case "sold_out":
      return l.instead
        ? { title: `${name} is sold out`, text: `Next roast ${w.day(l.instead, today)}`, takes: "Switch" }
        : { title: `${name} is sold out`, text: "No roast is planned yet", looks: "Tell me" };
    case "gone":
      return { title: `${name} is gone`, text: `${shop} took it off the menu`, looks: "See" };
    case "size_gone":
      return l.otherSize
        ? {
            title: `${name} in ${l.size} is gone`,
            text: `There is ${l.otherSize.size} for ${w.usd(l.otherSize.priceCents)}`,
            takes: "Switch",
          }
        : { title: `${name} in ${l.size} is gone`, text: "Other sizes may be there", looks: "See" };
    case "shop_paused":
      return {
        title: `${shop} is on a break`,
        text: l.seller?.backOn
          ? `They take orders again on ${w.day(l.seller.backOn, today)}`
          : "They take no orders right now",
        looks: "Tell me",
      };
    default:
      break;
  }
  const [c] = l.changed;
  switch (c?.what) {
    case "day":
      return {
        title: `${name} moved`,
        text: `Now roasts ${w.day(c.now, today)}. Orders for ${w.monthDay(c.was)} closed`,
      };
    case "price":
      return { title: `${name} has a new price`, text: `Now ${w.usd(c.now)}. It was ${w.usd(c.was)}` };
    case "grind":
      return {
        title: `${name} comes ground another way`,
        text: `They do not grind for ${w.grind(c.was)} any more. Now ${w.grind(l.grind)}`,
      };
    case "fewer":
      return { title: `Fewer ${name} left`, text: `There ${c.now === 1 ? "is" : "are"} only ${c.now} left` };
    default:
      return null;
  }
}

export const isOdd = (l: BagLine): boolean => l.problem !== null || l.changed.length > 0;

/**
 * What stands on the page now is what they have seen. `also`: this line goes on with the next roast or another size. Without it, what
 * cannot be bought any more leaves the bag.
 */
export function accepted(bag: BagHere, checked: Bag, also?: BagLine): BagHere {
  return {
    ...bag,
    lines: bag.lines.flatMap((wish, i) => {
      const l = checked.lines[i];
      if (!l) return [wish];
      if (l === also && l.instead)
        return [{ ...wish, from: "roast" as const, saw: { priceCents: l.priceCents, day: l.instead } }];
      if (l === also && l.otherSize) return [{ ...wish, variantId: l.otherSize.variantId, saw: null }];
      if (l.problem !== null) return also ? [wish] : [];
      return [
        {
          ...wish,
          grind: l.grind as typeof wish.grind,
          quantity: l.quantity,
          saw: { priceCents: l.priceCents, day: l.day },
        },
      ];
    }),
  };
}

const COUNT = ["", "One thing", "Two things", "Three things", "Four things", "Five things"];
export const howMany = (n: number): string => `${COUNT[n] ?? `${n} things`} changed while this waited.`;
