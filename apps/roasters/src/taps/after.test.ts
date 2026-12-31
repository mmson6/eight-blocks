import type { CoffeeAtWork, RoastPlan, Today, Waiting } from "@eightblocks/contracts";
import { describe, expect, it, vi } from "vitest";
import { learnServerClock } from "../shop/server-clock";
import { hereAfter, keepAfter, planAfter } from "./after";
import type { KeptTap, Tap } from "./queue";

vi.mock("./queue", () => ({}));

const NINE = Date.parse("2027-04-20T14:00:00Z");
const tap = (what: Tap, minutes = 0): KeptTap => ({
  id: `${minutes}`,
  shop: "blue-door",
  at: NINE + minutes * 60_000,
  tap: what,
  isDone: false,
});
const roasted = (products: string[] | null) =>
  ({ what: "roasted", roast: "r", products, on: "2027-04-20" }) as Tap;
const undo = { what: "undo_roasted", roast: "r" } as Tap;
const coffee = (id: string, isRoasted = false) =>
  ({ id, bags: 2, roasted: isRoasted, done: [], isBlend: false }) as unknown as CoffeeAtWork;
const plan = (...coffees: CoffeeAtWork[]) =>
  ({
    id: "r",
    status: "closed",
    roastedAt: null,
    undoUntil: null,
    coffees,
    bagsToPack: [],
  }) as unknown as RoastPlan;
const seen = (p: RoastPlan) => ({
  status: p.status,
  at: p.roastedAt,
  until: p.undoUntil,
  roasted: p.coffees.filter((c) => c.roasted).map((c) => c.id),
});

describe("a roast with what was tapped here, before our server knows it", () => {
  const both = plan(coffee("guji"), coffee("rwanda"));

  it("everything is roasted, and for ten minutes it can be taken back", () => {
    expect(seen(planAfter(both, [tap(roasted(null))]))).toEqual({
      status: "roasted",
      at: "2027-04-20T14:00:00.000Z",
      until: "2027-04-20T14:10:00.000Z",
      roasted: ["guji", "rwanda"],
    });
  });
  it("the clock of this tablet is four minutes ahead: every time is that of our server", () => {
    learnServerClock("2027-04-20T13:56:00.000Z", NINE);
    expect(seen(planAfter(both, [tap(roasted(null))]))).toMatchObject({
      at: "2027-04-20T13:56:00.000Z",
      until: "2027-04-20T14:06:00.000Z",
    });
    learnServerClock("2027-04-20T14:00:00.000Z", NINE);
  });
  it("only some of it: the roast goes on, and this can be taken back, too", () => {
    expect(seen(planAfter(both, [tap(roasted(["rwanda"]))]))).toEqual({
      status: "closed",
      at: null,
      until: "2027-04-20T14:10:00.000Z",
      roasted: ["rwanda"],
    });
  });
  it("the rest an hour later makes it complete", () => {
    const later = planAfter(plan(coffee("guji"), coffee("rwanda", true)), [tap(roasted(["guji"]), 60)]);
    expect(seen(later)).toMatchObject({ status: "roasted", at: "2027-04-20T15:00:00.000Z" });
  });
  it("taken back: nothing is roasted, also when our server knew it already", () => {
    const known = { ...plan(coffee("guji", true), coffee("rwanda", true)), status: "roasted" as const };
    expect(seen(planAfter(known, [tap(undo, 2)]))).toEqual({
      status: "closed",
      at: null,
      until: null,
      roasted: [],
    });
    expect(seen(planAfter(both, [tap(roasted(null)), tap(undo, 1)]))).toMatchObject({ roasted: [] });
  });
  it("a tap for another roast changes nothing here", () => {
    const other = { what: "roasted", roast: "x", products: null, on: "2027-04-22" } as Tap;
    expect(seen(planAfter(both, [tap(other)]))).toEqual(seen(both));
  });
});

describe("ready bags that were sold, with what was tapped here", () => {
  const line = (number: string, ...bags: number[]) =>
    ({
      number,
      keep: { until: null, bags: bags.map((bag) => ({ item: number, bag })) },
    }) as unknown as Today["toKeep"][number];
  const pack = (number: string, bags: number[], packed = true) =>
    ({ what: "pack", bags: bags.map((bag) => ({ item: number, bag })), packed }) as Tap;
  const left = (...taps: Tap[]) =>
    keepAfter(
      [line("one", 1), line("two", 1, 2)],
      taps.map((t, i) => tap(t, i)),
    ).map((l) => l.number);

  it("a line is gone once every bag of it is set aside, and there again after an undo", () => {
    expect(left()).toEqual(["one", "two"]);
    expect(left(pack("one", [1]))).toEqual(["two"]);
    expect(left(pack("two", [1]))).toEqual(["one", "two"]);
    expect(left(pack("two", [1, 2]))).toEqual(["one"]);
    expect(left(pack("one", [1]), pack("one", [1], false))).toEqual(["one", "two"]);
  });
});

describe("who stands at the counter, with what was tapped here", () => {
  const who = (id: string, ...numbers: string[]) =>
    ({ id, orders: numbers.map((number) => ({ number })) }) as unknown as Waiting;
  const here = [who("dana", "EB-1"), who("owen", "EB-2", "EB-3")];
  const give = (...numbers: string[]) =>
    ({ what: "hand_over", numbers, proof: "name", code: null, idSeen: false }) as Tap;
  const left = (...taps: KeptTap[]) => hereAfter(here, taps).map((h) => h.orders.map((o) => o.number));

  it("nobody who has their coffee", () => {
    expect(left()).toEqual([["EB-1"], ["EB-2", "EB-3"]]);
    expect(left(tap(give("EB-1")))).toEqual([["EB-2", "EB-3"]]);
    expect(left(tap(give("EB-2", "EB-3")))).toEqual([["EB-1"]]);
  });
  it("still there with the bag that is missing, and after an undo", () => {
    expect(left(tap(give("EB-2")))).toEqual([["EB-1"], ["EB-3"]]);
    expect(left(tap(give("EB-1")), tap({ what: "undo_hand_over", number: "EB-1" }, 1))).toHaveLength(2);
  });
});
