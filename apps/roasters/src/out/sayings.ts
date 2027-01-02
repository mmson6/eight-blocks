import * as w from "@eightblocks/words";
import type { Saying, Sayings } from "../platform/outside.types";
import type { AllSays, CountSays, RoastSays, ShopSays, Turn } from "./turns";

// "What do I roast today in Eight Blocks?" and "Who is waiting?" (roasters 9.7). The app writes in advance what is true from when on, because Siri
// has no time to ask our server.

const NOBODY = "Please open the app once and sign in.";
const OLD = "Please open the app once.";
const NOT_FOR_YOU = "Only whoever works in the shop hears that.";
/** The number that a widget shows when there is none, and the line below it that says to open the app. */
const isOld = (line: string): boolean => line.startsWith("Open the app");

/** "Three coffees, 32.2 pounds of green. Start with Honduras Marcala: 4 times 4.9." */
export function roastSpoken(s: RoastSays): string {
  if (s.big === "–")
    return s.line === "None is planned" ? "No roast is planned." : isOld(s.line) ? OLD : NOT_FOR_YOU;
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
  if (s.big === "–") return isOld(s.line) ? OLD : NOT_FOR_YOU;
  const n = Number(s.big);
  return n === 0
    ? "Nobody waits. The shelf is empty."
    : `${w.sentence(w.numberWord(n))} ${n === 1 ? "person has" : "people have"} a bag on the shelf: ${s.line}.`;
}

const LONG_DAYS: Readonly<Record<string, string>> = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};
const withHour = (says: string, asOf: string): Saying => ({
  now: says,
  later: asOf === "" ? says : `As of ${LONG_DAYS[asOf] ?? asOf}: ${says}`,
});

/** Of the shop that was open last: nobody says the name of the shop to a phone. */
export function sayings(turns: readonly Turn<AllSays>[]): Sayings {
  const each = (of: (s: ShopSays) => Saying): Turn<Saying>[] =>
    turns.map(({ from, says: { shops, last } }) => {
      const shop = shops[last];
      return { from, says: shop ? of(shop) : withHour(NOBODY, "") };
    });
  return {
    at: turns[0]?.from ?? 0,
    roast: each(({ roast }) => withHour(roastSpoken(roast), roast.asOf)),
    waits: each(({ shelf }) => withHour(waitsSpoken(shelf), shelf.asOf)),
  };
}
