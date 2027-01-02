import { describe, expect, it } from "vitest";
import { dayInWords, roastsOn } from "./words";

describe("a regular order in words", () => {
  it("names the days of the roasts", () => {
    expect(dayInWords("2027-04-16", "2027-04-15")).toBe("tomorrow, Fri, Apr 16");
    expect(dayInWords("2027-04-20", "2027-04-15")).toBe("Tue, Apr 20");
    expect(dayInWords("2027-04-30", "2027-04-15")).toBe("Fri, Apr 30");
    expect(roastsOn("Cedar & Sons Coffee", ["2027-04-16", "2027-04-30"])).toBe(
      "Cedar & Sons roasts it on Fridays",
    );
    expect(roastsOn("Blue Door Roasters", ["2027-04-20", "2027-04-22"])).toMatch(/^Blue Door roasts it Tue/);
  });
});
