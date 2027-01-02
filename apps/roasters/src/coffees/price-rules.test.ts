import { describe, expect, it } from "vitest";
import { oddPrice, saysWorth, worthOf } from "./price-rules";

describe("another price", () => {
  it("may lose a few people when it is higher", () => {
    // 13.24 becomes 14.11: with one in 17 gone, 16 × 14.11 is still more than 17 × 13.24.
    expect(worthOf(1324, 1411)).toEqual({ is: "dearer", people: 17 });
    expect(16 * 1411).toBeGreaterThanOrEqual(17 * 1324);
    expect(15 * 1411).toBeLessThan(16 * 1324);
  });

  it("needs more bags when it is lower", () => {
    expect(worthOf(1411, 1324)).toEqual({ is: "cheaper", bags: 15 });
    expect(16 * 1324).toBeGreaterThanOrEqual(15 * 1411);
    expect(saysWorth({ is: "cheaper", bags: 1 })).toBe(
      "The lower price is worth it if you sell twice as many bags.",
    );
  });

  it("asks once more when it moves by more than a quarter", () => {
    expect(oddPrice(2200, 2300)).toBeNull();
    expect(oddPrice(2000, 2500)).toBeNull();
    expect(oddPrice(2200, 220)).toBe("That is $19.80 less than now. Is it right?");
    expect(oddPrice(2200, 5200)).toBe("That is $30.00 more than now. Is it right?");
    expect(oddPrice(null, 5200)).toBeNull();
  });

  it("says nothing about the same price, and says it when nothing is left", () => {
    expect(worthOf(1324, 1324)).toBeNull();
    expect(worthOf(0, 500)).toBeNull();
    expect(worthOf(1324, -20)).toEqual({ is: "nothing" });
  });
});
