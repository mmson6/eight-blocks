import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { cardFees } from "./card-fee";

const card = { rateBps: 290, fixed: cents(30) };
const fees = (...totals: number[]) => cardFees(card, totals.map(cents));

describe("the card fee of one payment", () => {
  it("is shared by what each order costs, and the parts are the whole", () => {
    // $19.33 and $48.13 in one payment of $67.46: $1.96 and 30 cents.
    expect(fees(1933, 4813)).toEqual([65, 161]);
    expect(fees(6746)).toEqual([226]);
    expect(fees(100, 100, 100).reduce<number>((n, f) => n + f, 0)).toBe(39);
  });
  it("is nothing when nothing was paid", () => {
    expect(fees(0, 0)).toEqual([0, 0]);
    expect(fees()).toEqual([]);
  });
  it("refuses what cannot be", () => {
    expect(() => fees(100, -1)).toThrow("A payment has no negative part");
    expect(() => cardFees({ ...card, rateBps: 10_001 }, [cents(100)])).toThrow("basis points");
  });
});
