import { describe, expect, it } from "vitest";
import { applyRate, cents, dollarsThatAddUp, formatUsd } from "./money";

describe("cents", () => {
  it("rejects fractions, so a float can never become money by accident", () => {
    expect(() => cents(21.99)).toThrow(RangeError);
    expect(() => cents(Number.NaN)).toThrow(RangeError);
  });
});

describe("applyRate", () => {
  it.each([
    [2200, 2500, 550], // $22.00 at 25%
    [2200, 1000, 220], // $22.00 at 10%
    [2200, 0, 0],
    [1999, 2500, 500], // 499.75 rounds up
    [1001, 2500, 250], // 250.25 rounds down
    [1002, 2500, 251], // 250.5 rounds up: halves go up
    [1, 2500, 0], // 0.25 rounds down
    [0, 2500, 0],
  ])("%i cents at %i bps → %i cents", (amount, bps, expected) => {
    expect(applyRate(cents(amount), bps)).toBe(expected);
  });

  it("rejects rates outside 0-100%", () => {
    expect(() => applyRate(cents(100), -1)).toThrow(RangeError);
    expect(() => applyRate(cents(100), 10_001)).toThrow(RangeError);
    expect(() => applyRate(cents(100), 12.5)).toThrow(RangeError);
  });
});

describe("formatUsd", () => {
  it("prints dollars and two digits of cents", () => {
    expect(formatUsd(cents(1556))).toBe("$15.56");
    expect(formatUsd(cents(5))).toBe("$0.05");
    expect(formatUsd(cents(-300))).toBe("-$3.00");
  });
});

describe("dollarsThatAddUp", () => {
  const list = (...dollars: number[]) => dollars.map((d) => cents(Math.round(d * 100)));

  it("leaves a list alone when plain rounding already works", () => {
    expect(dollarsThatAddUp(list(10.2, 20.1, 30))).toEqual([10, 20, 30]);
  });
  it("moves the part that is closest to the next dollar", () => {
    // Rounded alone: 3 + 3 + 3 = 9, but the total is 10.
    expect(dollarsThatAddUp(list(3.4, 3.3, 3.45))).toEqual([3, 3, 4]);
  });
  it("works with money that went down as well as up", () => {
    // Rounded alone: 58 + 24 - 49 - 73 = -40, but the page says the week changed by -39.
    expect(dollarsThatAddUp(list(57.6, 23.6, -48.51, -72.6), -39)).toEqual([58, 24, -48, -73]);
  });
  it("leaves a part alone that people see on another page too", () => {
    // Beans 978.60 and the shop 1,099.55 have to give 2,078. The shop is $1,100 everywhere else.
    expect(dollarsThatAddUp(list(978.6, 1099.55), 2078)).toEqual([979, 1099]);
    expect(dollarsThatAddUp(list(978.6, 1099.55), 2078, [1])).toEqual([978, 1100]);
  });
  it("still adds up when every part is said to stand alone", () => {
    expect(dollarsThatAddUp(list(3.4, 3.3, 3.45), 10, [0, 1, 2])).toEqual([3, 3, 4]);
  });
  it("has nothing to add up in an empty list", () => {
    expect(dollarsThatAddUp([])).toEqual([]);
  });
});
