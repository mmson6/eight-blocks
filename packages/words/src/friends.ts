import { count } from "./base";
import { OFF_WORDS } from "./orders";

// What somebody has tried (Web 12.8), and bringing a friend (12.10).

/** "8 coffees from 2 of the 5 roasters here" */
export function triedSay(o: {
  readonly coffees: number;
  readonly shops: number;
  readonly shopsHere: number;
}): string {
  const from =
    o.shops > o.shopsHere || o.shopsHere < 2
      ? count(o.shops, "roaster")
      : o.shops === o.shopsHere
        ? `all ${o.shopsHere} roasters here`
        : `${o.shops} of the ${o.shopsHere} roasters here`;
  return `${count(o.coffees, "coffee")} from ${from}`;
}

/** What we know about a coffee when they wrote nothing down. */
export function insteadOfANote(n: {
  readonly opinion: { readonly from: "said" | "taste_refund" | "came_back" } | null;
  readonly because: keyof typeof OFF_WORDS | null;
  readonly times: number;
}): string {
  if (n.because) return OFF_WORDS[n.because];
  if (n.opinion?.from === "taste_refund") return "You had your money back for it";
  return n.times > 1 ? `Bought ${n.times} times` : "";
}
