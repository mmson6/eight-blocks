import type { CoffeeSheet } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { changesOf, typedOf } from "./changes";
import { backOn, waysOf } from "./ways";

const coffee = {
  name: "Ethiopia Guji Hambela",
  taste: "fruity",
  roastLevel: "light",
  notes: ["peach", "jasmine"],
  origin: "Ethiopia",
  process: null,
  decaf: false,
  organic: false,
  flavored: false,
  ingredients: null,
  allergens: null,
  bestFrom: 7,
  bestUntil: null,
  maxBags: null,
  days: ["tue"],
} as unknown as CoffeeSheet;

describe("what somebody has changed about a coffee", () => {
  const before = typedOf(coffee);
  it("sends nothing that is as it was, so nobody overwrites somebody else", () => {
    expect(changesOf(before, { ...before })).toEqual({});
    expect(changesOf(before, { ...before, name: " Ethiopia Guji " })).toEqual({ name: "Ethiopia Guji" });
  });
  it("reads what was typed", () => {
    expect(changesOf(before, { ...before, notes: "peach, , honey,lime " })).toEqual({
      notes: ["peach", "honey", "lime"],
    });
    expect(changesOf(before, { ...before, bestFrom: "", maxBags: "12", process: "Washed" })).toEqual({
      bestFrom: null,
      maxBags: 12,
      process: "Washed",
    });
  });
});

describe("what can be said about a coffee that is gone", () => {
  const today = "2027-04-20";
  const next = { on: "2027-04-22" } as CoffeeSheet["next"];
  const on = { saleState: "on_sale", next, after: "2027-04-27", without: null } as const;
  const keys = (c: Parameters<typeof waysOf>[0], leads: boolean) =>
    waysOf(c, { leads, today }).map((x) => x.next);
  it("asks staff two things, and whoever leads the shop two more", () => {
    expect(keys(on, false)).toEqual(["once", "sold_out"]);
    expect(keys(on, true)).toEqual(["once", "sold_out", "season_over", "draft"]);
  });
  it("offers what is not true yet", () => {
    expect(keys({ ...on, saleState: "sold_out" }, false)).toEqual(["on_sale"]);
    expect(keys({ ...on, without: "2027-04-22" }, false)).toEqual(["sold_out"]);
    expect(keys({ ...on, next: null }, false)).toEqual(["sold_out"]);
  });
  it("knows for which roast it is back, before our server has heard of it and after", () => {
    expect(backOn({ next, after: "2027-04-27", without: "2027-04-22" })).toBe("2027-04-27");
    const later = { on: "2027-04-27" } as CoffeeSheet["next"];
    expect(backOn({ next: later, after: "2027-04-29", without: "2027-04-22" })).toBe("2027-04-27");
    expect(backOn({ next: null, after: null, without: "2027-04-22" })).toBeNull();
  });
});
