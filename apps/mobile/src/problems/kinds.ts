import type { Order, ProblemKind } from "@eightblocks/contracts";
import type { Href } from "expo-router";
import { paths } from "../paths";

/** The pages behind "What went wrong?". Some of them hold several kinds. */
export type ProblemOf = "wrong" | "bag" | "beans" | "taste" | "missing" | "counter" | "payment" | "safety";

/** What a bag or a box can have. The first one is chosen when the page opens. */
export const BAG_KINDS: Readonly<
  Record<
    "wrong" | "bag",
    readonly { readonly kind: ProblemKind; readonly name: string; readonly help: string }[]
  >
> = {
  wrong: [
    {
      kind: "wrong_grind",
      name: "The grind is wrong",
      help: "The label with the roast date is the most useful one.",
    },
    {
      kind: "wrong_coffee",
      name: "It is another coffee",
      help: "The label with the roast date is the most useful one.",
    },
  ],
  bag: [
    {
      kind: "missing_bag",
      name: "A bag is missing",
      help: "All bags you got, or the bag on a kitchen scale.",
    },
    {
      kind: "too_little",
      name: "There is too little in it",
      help: "All bags you got, or the bag on a kitchen scale.",
    },
    { kind: "torn_bag", name: "It is torn, leaking, or badly closed", help: "Where it is torn or open." },
    {
      kind: "old_date",
      name: "The roast date is older than promised",
      help: "The label with the roast date.",
    },
    {
      kind: "damaged_box",
      name: "The box was damaged",
      help: "The box from outside, and what became of the bags.",
    },
  ],
};

interface Line {
  readonly name: string;
  readonly to: Href;
}

/** What can be wrong with this order right now. A line that cannot fit is not there. */
export function linesFor(o: Order, item: string | null): { readonly coffee: Line[]; readonly rest: Line[] } {
  const page = (what: ProblemOf): Href => paths.problemOf(o.number, what, item ? { item } : {});
  const isInHand =
    !o.isReplaced &&
    (["roasted", "ready", "shipped", "fulfilled", "expired"].includes(o.status) || o.gotItAt !== null);
  return {
    coffee: isInHand
      ? [
          { name: "Wrong coffee or grind", to: page("wrong") },
          { name: "Missing, torn, or an old date", to: page("bag") },
          { name: "It tastes burnt or stale", to: page("beans") },
          { name: "I do not like the taste", to: page("taste") },
        ]
      : [],
    rest: [
      // Another bag goes out instead, and what happens to that one is told on its own page.
      ...(o.isReplaced
        ? []
        : [
            o.get === "shipping"
              ? { name: "It did not arrive", to: page("missing") }
              : { name: "Trouble at the counter", to: page("counter") },
          ]),
      ...(o.replaces ? [] : [{ name: "Something about the payment", to: page("payment") }]),
    ],
  };
}

/** Which coffee it is about. With one in the order nobody has to say it. */
export const itemOf = (o: Order, item: string | undefined): Order["items"][number] | null =>
  o.items.find((i) => i.id === item) ?? (o.items.length === 1 ? (o.items[0] ?? null) : null);
