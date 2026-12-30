import * as w from "@eightblocks/words";
import type { Tap } from "./queue";

/** What somebody has tapped, for a page that shows it to them once more. `name`: whose order it is, if it is about one. */
export function tapSays(t: Tap, name: string | null): string {
  const theirs = name ? `${name}’s` : "a customer’s";
  switch (t.what) {
    case "hand_over":
      return t.numbers.length > 1 ? `Handed over ${theirs} bags` : `Handed over ${theirs} bag`;
    case "undo_hand_over":
      return `Took back that ${name ?? "somebody"} has the bag`;
    case "ready":
      return t.numbers.length > 1
        ? `${w.sentence(w.numberWord(t.numbers.length))} orders are on the shelf`
        : `Put ${theirs} bag on the shelf`;
    case "undo_ready":
      return t.numbers.length > 1
        ? "Took them off the shelf again"
        : `Took ${theirs} bag off the shelf again`;
    case "roasted":
      return t.products === null ? "Everything is roasted" : "A part of the roast is done";
    case "undo_roasted":
      return "Took back that it is roasted";
    case "pack":
      return `${t.packed ? "Packed" : "Unpacked"} ${w.count(t.bags.length, "bag")}`;
    case "batch_in":
      return `Batch ${t.number} went into the roaster`;
    case "batch_out":
      return `Batch ${t.number} did not go into the roaster`;
    case "weigh":
      return `Weighed batch ${t.number}`;
    case "another_bag":
      return `Gave ${name ?? "a customer"} another bag`;
    case "still_here":
      return `${w.sentence(theirs)} bag is still here`;
    case "ready_bags":
      return `${w.sentence(w.count(t.bags, "ready bag"))} to buy`;
    case "shelf_right":
      return "Counted the shelf before closing";
    case "count_green":
      return "Counted the green coffee";
    case "green_here":
      return `${t.name ?? "Green coffee"} has arrived`;
    case "went_out":
      return "An order of a café went out";
    case "sold_out":
      return t.on ? "Sold out for one roast" : "Marked a coffee sold out";
  }
}

/** The order that it is about, if it is about one. */
export const orderOf = (t: Tap): string | null =>
  "number" in t && typeof t.number === "string" ? t.number : "numbers" in t ? (t.numbers[0] ?? null) : null;
