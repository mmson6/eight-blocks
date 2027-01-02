import { describe, expect, it } from "vitest";
import { chooseHero } from "./choose";

type Input = Parameters<typeof chooseHero>[0];
type Shelf = NonNullable<Input["shelf"]>;
const bag = (id: string, from: string, more: object = {}) =>
  ({ id, state: "open", best: { from, until: "2027-05-14" }, cups: 9, ...more }) as Shelf["bags"][number];
const next = (hurry: boolean) => ({ bag: "a", hurry }) as NonNullable<Shelf["next"]>;
const live = (is: string) =>
  ({ number: "EB-1", state: { is, mayWait: false } }) as NonNullable<Input["live"]>;
const today = "2027-04-27";
const OLD = bag("a", "2027-04-20");
const FRESH = bag("b", today);

describe("the first thing on Today", () => {
  const is = (o: Partial<Input>) => chooseHero({ live: null, shelf: null, ...o });
  const shelf = (more: Partial<Shelf>): Shelf => ({ today, bags: [OLD], next: null, tried: 1, ...more });

  it("is what waits at the counter, before everything else", () => {
    const all = shelf({ bags: [OLD, FRESH], next: next(true) });
    expect(is({ live: live("ready"), shelf: all })).toEqual({ is: "ready", number: "EB-1" });
    expect(is({ shelf: all })).toMatchObject({ is: "low", bag: OLD });
    expect(is({ live: live("in_a_roast"), shelf: { ...all, next: null } })).toMatchObject({
      is: "best",
      bag: FRESH,
    });
    expect(is({ live: live("on_its_way"), shelf: shelf({}) })).toEqual({ is: "order", number: "EB-1" });
  });

  it("is an order about which they have to choose, also while the coffee at home ends", () => {
    expect(is({ live: live("asks"), shelf: shelf({ next: next(true) }) })).toEqual({
      is: "order",
      number: "EB-1",
    });
  });

  it("is quiet while there is coffee and nothing to do", () => {
    expect(is({ shelf: shelf({ next: next(false) }) })).toMatchObject({
      is: "quiet",
      next: { hurry: false },
    });
    // What is in the freezer is not at its best today.
    expect(is({ shelf: shelf({ bags: [bag("b", today, { state: "frozen" })] }) })).toMatchObject({
      is: "quiet",
      bags: [],
    });
    // Their shelf is empty, and they had coffee from here before.
    expect(is({ shelf: shelf({ bags: [] }) })).toEqual({ is: "quiet", next: null, bags: [] });
  });

  it("is a coffee from close by for whoever is new, signed in or not", () => {
    expect(is({})).toEqual({ is: "first" });
    expect(is({ shelf: shelf({ bags: [], tried: 0 }) })).toEqual({ is: "first" });
  });
});
