import { describe, expect, it } from "vitest";
import { usualMailHolidays } from "./mail-holidays";

describe("the usual days without mail", () => {
  // As USPS has published them for 2027. July 4 is a Sunday.
  it("are the ones of the list for 2027", () => {
    expect(usualMailHolidays(2027).map((h) => h.on)).toEqual([
      "2027-01-01",
      "2027-01-18",
      "2027-02-15",
      "2027-05-31",
      "2027-06-19",
      "2027-07-05",
      "2027-09-06",
      "2027-10-11",
      "2027-11-11",
      "2027-11-25",
      "2027-12-25",
    ]);
  });

  it("move with the calendar", () => {
    const days = usualMailHolidays(2028).map((h) => h.on);
    expect(days).toContain("2028-01-17");
    expect(days).toContain("2028-05-29");
    expect(days).toContain("2028-11-23");
    expect(new Set(days).size).toBe(11);
  });
});
