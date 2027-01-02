import type { CoffeeSheet } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { changesOf, typedOf } from "./changes";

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
