import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import { comesNext, type RegularFacts, regularNow, type TurnFacts, turnNow } from "./regular-now";

// It is Tuesday, April 27, 2027. Every two weeks on Fridays. Orders for April 30 close on Thursday at 6:00 pm in Chicago, and nobody knows the roasts
// after that one yet.

const CLOSES = new Date("2027-04-29T23:00:00Z");
type Said = NonNullable<TurnFacts["bank"]>["said"];
type Order = Omit<RegularFacts, "today" | "turns" | "backOn" | "lastDay"> & {
  readonly backOn: string | null;
  readonly lastDay: string | null;
  readonly said: Said | null;
  readonly skipped: string | null;
};
function stands(more: Partial<Order>) {
  const o: Order = {
    status: "active",
    paused: null,
    why: null,
    backOn: null,
    lastDay: null,
    said: null,
    skipped: null,
    ...more,
  };
  const day = (d: string | null) => d && plainDate(d);
  const facts = { ...o, backOn: day(o.backOn) || null, lastDay: day(o.lastDay) || null };
  const days = o.status === "active" ? ["2027-04-30", "2027-05-14", "2027-05-28"] : [];
  const turns = days.map((on, i) => ({
    on,
    state: turnNow(
      {
        on: plainDate(on),
        closes: i === 0 ? CLOSES : null,
        isSkipped: o.skipped === on,
        bank: i === 0 && o.said ? { said: o.said, total: cents(4813) } : null,
      },
      facts,
      "America/Chicago",
    ),
  }));
  return {
    now: regularNow({ ...facts, today: plainDate("2027-04-27"), turns }),
    turns: turns.map((t) => t.state.is),
    next: comesNext(turns)?.on ?? null,
  };
}
const waits = (because: "customer" | "card" | "coffee_gone" | "way" | "grind") =>
  ({ status: "paused", paused: { because, until: null } }) as const;

describe("what is true about a regular order right now", () => {
  it.each<[says: string, facts: Partial<Order>, now: object, turns: string[], next: string | null]>([
    ["it goes on", {}, { is: "goes_on" }, ["planned", "planned", "planned"], "2027-04-30"],
    [
      "one is skipped",
      { skipped: "2027-04-30" },
      { is: "goes_on" },
      ["skipped", "planned", "planned"],
      "2027-05-14",
    ],
    [
      "the card did not work",
      { said: "card_failed" },
      { is: "goes_on" },
      ["card_failed", "planned", "planned"],
      "2027-04-30",
    ],
    // What the bank keeps ready has its place, whatever the shop does with the coffee since then.
    ...(
      [
        ["gone", "coffee_is_over", "with_another_coffee", null],
        ["way", "way_is_over", "in_another_way", null],
        ["sold_out", "sold_out", "if_they_have_it", "2027-04-30"],
      ] as const
    ).flatMap(([why, is, then, next]): [string, Partial<Order>, object, string[], string | null][] => [
      [`${why}, and nothing is set aside`, { why }, { is, yours: null }, [then, then, then], next],
      [
        `${why}, and the money was set aside before`,
        { why, said: "set_aside" },
        { is, yours: "2027-04-30" },
        ["set_aside", then, then],
        "2027-04-30",
      ],
    ]),
    [
      "the coffee is over, and the card did not work: another card would bring nothing",
      { why: "gone", said: "card_failed" },
      { is: "coffee_is_over", waits: false },
      ["with_another_coffee", "with_another_coffee", "with_another_coffee"],
      null,
    ],
    [
      "the shop is back on the morning of the day on which orders close",
      { why: "shop_away", backOn: "2027-04-29" },
      { is: "shop_is_away", until: "2027-04-29" },
      ["planned", "planned", "planned"],
      "2027-04-30",
    ],
    [
      "a day later is too late, and nobody roasts what was set aside, either",
      { why: "shop_away", backOn: "2027-04-30", said: "set_aside" },
      { is: "shop_is_away", until: "2027-04-30" },
      ["away", "planned", "planned"],
      "2027-05-14",
    ],
    [
      "it has not said when it is back",
      { why: "shop_away", said: "set_aside" },
      { is: "shop_is_away", until: null },
      ["if_they_are_back", "if_they_are_back", "if_they_are_back"],
      null,
    ],
    [
      "the shop leaves",
      { lastDay: "2027-06-15" },
      { is: "shop_leaves", lastDay: "2027-06-15" },
      ["planned", "planned", "planned"],
      "2027-04-30",
    ],
    // It waits. What they wanted themselves goes before everything else.
    [
      "they paused it, and the coffee is over",
      { ...waits("customer"), why: "gone" },
      { is: "paused" },
      [],
      null,
    ],
    ["it has no card", waits("card"), { is: "waits_for_card" }, [], null],
    [
      "the coffee is over",
      { ...waits("coffee_gone"), why: "gone" },
      { is: "coffee_is_over", waits: true },
      [],
      null,
    ],
    ["it is there again", waits("coffee_gone"), { is: "can_go_on", again: "coffee" }, [], null],
    ["so is the grind", waits("grind"), { is: "can_go_on", again: "grind" }, [], null],
    ["they stopped it", { status: "stopped" }, { is: "stopped", shop: "stays" }, [], null],
    [
      "the shop has left since then",
      { status: "stopped", lastDay: "2027-04-20" },
      { is: "stopped", shop: "has_left" },
      [],
      null,
    ],
  ])("%s", (_, facts, now, turns, next) => {
    const is = stands(facts);
    expect(is.now).toMatchObject(now);
    expect(is).toMatchObject({ turns, next });
  });
});
