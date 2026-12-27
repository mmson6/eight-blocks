import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { MARKS, type OurShare, ordersSay, shareSays, wholeWeeks } from "./how-it-goes";

describe("the numbers of our own", () => {
  it("counts whole weeks, and not the one that runs", () => {
    const weeks = wholeWeeks(plainDate("2027-04-15"), 2);
    expect(weeks).toEqual([
      { from: "2027-03-29", until: "2027-04-04" },
      { from: "2027-04-05", until: "2027-04-11" },
    ]);
    // On a Monday the week before has just ended.
    expect(wholeWeeks(plainDate("2027-04-12"), 1)).toEqual([{ from: "2027-04-05", until: "2027-04-11" }]);
    expect(wholeWeeks(plainDate("2027-04-11"), 1)).toEqual([{ from: "2027-03-29", until: "2027-04-04" }]);
    expect(wholeWeeks(plainDate("2027-04-15"))).toHaveLength(8);
  });

  it.each([
    ["again", 30, "good"],
    ["again", 29, "look"],
    ["again", 20, "look"],
    ["again", 19, "worry"],
    ["nearby_pickup", 50, "good"],
    ["nearby_pickup", 24, "worry"],
    ["on_time", 95, "good"],
    ["on_time", 90, "look"],
    ["on_time", 89, "worry"],
    // Here less is better.
    ["stops", 7, "good"],
    ["stops", 8, "look"],
    ["stops", 10, "look"],
    ["stops", 11, "worry"],
    ["largest_shop", 40, "good"],
    ["largest_shop", 50, "look"],
    ["largest_shop", 51, "worry"],
  ] as const)("%s: %i of 100 is %s", (what, part, verdict) => {
    expect(shareSays(what, part, 100)).toEqual({ part, of: 100, bps: part * 100, verdict });
  });

  it("says nothing about a few, but shows them", () => {
    for (const what of Object.keys(MARKS) as OurShare[]) {
      expect(shareSays(what, 0, 0)).toEqual({ part: 0, of: 0, bps: null, verdict: "too_few" });
      expect(shareSays(what, 19, 19)).toMatchObject({ bps: 10_000, verdict: "too_few" });
      expect(shareSays(what, 10, 20).verdict).not.toBe("too_few");
      expect(MARKS[what].good).not.toBe(MARKS[what].worry);
    }
  });

  it("orders: more than last week is good, three weeks without a better one are a warning", () => {
    expect(ordersSay([10, 12, 14, 15])).toBe("good");
    expect(ordersSay([10, 15, 14, 13])).toBe("look");
    expect(ordersSay([15, 12, 14, 15])).toBe("worry");
    expect(ordersSay([15, 12, 14, 16])).toBe("good");
    // Only the last four weeks count.
    expect(ordersSay([99, 99, 10, 12, 14, 15])).toBe("good");
    expect(ordersSay([1, 2, 3, 4])).toBe("too_few");
    expect(ordersSay([5, 5, 5, 5])).toBe("worry");
    expect(ordersSay([40, 50, 60])).toBe("too_few");
    expect(ordersSay([])).toBe("too_few");
  });
});
