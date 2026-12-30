import * as w from "@eightblocks/words";
import type { Sayings } from "../platform/outside.types";
import type { AllSays, CountSays, RoastSays, Turn } from "./turns";

// "What do I roast today in Eight Blocks?" and "Who is waiting?" (roasters 9.7). The app writes in advance what is true from when on, because Siri
// has no time to ask our server.

const NOBODY = "Please open the app once and sign in.";
const OLD = "Please open the app once.";

/** "Three coffees, 32.2 pounds of green. Start with Honduras Marcala: 4 times 4.9." */
export function roastSpoken(s: RoastSays): string {
  if (s.big === "–") return s.line === "None is planned" ? "No roast is planned." : OLD;
  if (s.title === "Roasted")
    return s.line === "to pack"
      ? `It is roasted. ${s.big} ${s.unit} ${s.big === "1" ? "waits" : "wait"} to be packed.`
      : "It is roasted, and everything is packed.";
  if (s.coffees.length === 0) return `${s.title}: ${s.big} ${s.unit} so far. ${s.line}.`;
  const [first] = s.coffees;
  const [times = "", each = ""] = (first?.says ?? "").replace(" lb", "").split(" × ");
  const all = s.coffees.length;
  const left = s.of > 0 && s.done > 0 ? ` ${s.done} of ${s.of} batches are done.` : "";
  return `${w.sentence(w.numberWord(all))} ${all === 1 ? "coffee" : "coffees"}, ${s.big} pounds of green.${left} Start with ${w.shortCoffee(first?.name ?? "")}${each ? `: ${times} times ${each}` : ""}.`;
}
/** "Two people have a bag on the shelf: Marcus and Nina." */
export function waitsSpoken(s: CountSays): string {
  if (s.big === "–") return OLD;
  const n = Number(s.big);
  return n === 0
    ? "Nobody waits. The shelf is empty."
    : `${w.sentence(w.numberWord(n))} ${n === 1 ? "person has" : "people have"} a bag on the shelf: ${s.line}.`;
}

/** Of the shop that was open last: nobody says the name of the shop to a phone. */
export function sayings(turns: readonly Turn<AllSays>[]): Sayings {
  const each = (of: (s: AllSays) => string): Turn<string>[] =>
    turns.map(({ from, says }) => ({ from, says: of(says) }));
  return {
    roast: each((s) => {
      const shop = s.shops[s.last];
      return shop ? roastSpoken(shop.roast) : NOBODY;
    }),
    waits: each((s) => {
      const shop = s.shops[s.last];
      return shop ? waitsSpoken(shop.shelf) : NOBODY;
    }),
  };
}
