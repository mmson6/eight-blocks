import { describe, expect, it } from "vitest";
import { addMonths, plainDate } from "../shared/plain-date";
import { lastDayOf, planToOffer } from "./offer";

const rules = { partnerPlaces: 10, partnerMonths: 6 };

describe("what a shop is offered before it signs", () => {
  it("the first ten are early partners for six months, everybody after them gets the standard plan", () => {
    expect(planToOffer(0, rules)).toEqual({ planCode: "partner", months: 6 });
    expect(planToOffer(9, rules)).toEqual({ planCode: "partner", months: 6 });
    expect(planToOffer(10, rules)).toEqual({ planCode: "standard", months: null });
  });

  it("the months count from the day the shop opens, and the standard plan does not end", () => {
    expect(lastDayOf(planToOffer(3, rules), plainDate("2027-04-19"))).toBe("2027-10-18");
    expect(lastDayOf(planToOffer(12, rules), plainDate("2027-04-19"))).toBeNull();
  });

  it("a month without that day ends on its last one", () => {
    expect(addMonths(plainDate("2027-08-31"), 6)).toBe("2028-02-29");
    expect(addMonths(plainDate("2027-10-15"), 3)).toBe("2028-01-15");
    expect(addMonths(plainDate("2027-01-31"), 1)).toBe("2027-02-28");
  });
});
