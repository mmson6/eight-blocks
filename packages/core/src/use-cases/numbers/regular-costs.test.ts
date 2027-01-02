import { describe, expect, it } from "vitest";
import { plainDate } from "../../shared/plain-date";
import { beginsOn } from "./regular-costs";

// Today is April 15, 2027. Wrong here, and the profit of every week before or after is wrong by the whole cost.
describe("the first day of a cost that somebody types", () => {
  const TODAY = plainDate("2027-04-15");
  it.each([
    ["it was always there", [], "2027-05-01", null],
    ["one like it is over", [[null, "2027-03-31"]], "2027-05-01", TODAY],
    ["in the place of one that ends", [[null, "2027-04-30"]], "2027-05-01", "2027-05-01"],
    ["the new place costs rent before the old one ends", [[null, "2027-05-31"]], "2027-05-01", "2027-05-01"],
    ["a new insurer, who is paid for a year already", [[null, "2027-07-31"]], "2028-04-10", "2027-08-01"],
    [
      "one like it gets another price",
      [
        [null, "2027-07-31"],
        ["2027-08-01", null],
      ],
      "2028-02-01",
      null,
    ],
  ] as const)("%s", (_, others, nextOn, first) => {
    const day = (d: string | null) => (d === null ? null : plainDate(d));
    const all = others.map(([startsOn, endedOn]) => ({
      category: "insurance" as const,
      startsOn: day(startsOn),
      endedOn: day(endedOn),
    }));
    expect(beginsOn(all, { category: "insurance", nextOn: plainDate(nextOn) }, TODAY)).toBe(first);
  });
});
