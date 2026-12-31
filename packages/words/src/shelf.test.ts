import { describe, expect, it } from "vitest";
import { BEST_DAYS_WRONG, MOST_BAGS_WRONG, mostBags, numberWrong } from "./shelf";

describe("the numbers of a coffee, as somebody types them", () => {
  it("reads a number, an empty field, and what is no number of bags", () => {
    expect([" 40 ", "", "  ", "0", "60647", "20 bags", "-3"].map(mostBags)).toEqual([
      40,
      null,
      null,
      false,
      false,
      false,
      false,
    ]);
  });
  it("says which number our server did not take", () => {
    expect(numberWrong({ fields: ["maxBags"] })).toBe(MOST_BAGS_WRONG);
    expect(numberWrong({ field: "bestUntil" })).toBe(BEST_DAYS_WRONG);
    expect(numberWrong({ fields: ["name"] })).toBeNull();
    expect(numberWrong({})).toBeNull();
  });
});
