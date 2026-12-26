import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { mayWriteAgainAt, morningAfter, newsProblem } from "./shop-news";

const at = (text: string) => new Date(`${text}T15:00:00Z`);

describe("a few words to followers", () => {
  it.each([
    ["Same farm as last year, washed this time.", null],
    ["   ", "empty"],
    ["a".repeat(401), "too_long"],
    ["Buy it at bluedoor.com instead", "leads_elsewhere"],
    ["Call us: 773-555-0142", "leads_elsewhere"],
    ["Write to ana@bluedoorroasters", "leads_elsewhere"],
    ["First roast is Tuesday, 12 oz for $22.00", null],
  ] as const)("%s", (body, problem) => {
    expect(newsProblem({ about: "new_coffee", hasCoffee: true, body })).toBe(problem);
  });

  it("wants a coffee to show, except for days off", () => {
    const body = "Back on Tuesday.";
    expect(newsProblem({ about: "just_roasted", hasCoffee: false, body })).toBe("no_coffee");
    expect(newsProblem({ about: "closed_days", hasCoffee: false, body })).toBeNull();
  });

  it("lets a shop write twice in thirty days, and says from when on it may again", () => {
    const now = at("2027-04-15");
    expect(mayWriteAgainAt([], now)).toBeNull();
    expect(mayWriteAgainAt([at("2027-04-10")], now)).toBeNull();
    expect(mayWriteAgainAt([at("2027-04-10"), at("2027-03-10")], now)).toBeNull();
    expect(mayWriteAgainAt([at("2027-04-10"), at("2027-03-20")], now)).toEqual(at("2027-04-19"));
    // The older one ends first, whatever order they come in.
    expect(mayWriteAgainAt([at("2027-03-20"), at("2027-04-10")], now)).toEqual(at("2027-04-19"));
  });

  it("goes out at the next eight o'clock", () => {
    const day = plainDate("2027-04-15");
    expect(morningAfter({ day, minutes: 7 * 60 + 59 })).toBe("2027-04-15");
    expect(morningAfter({ day, minutes: 8 * 60 })).toBe("2027-04-16");
  });
});
