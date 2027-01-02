import { weeksOf } from "@eightblocks/phone/kit/weeks";
import { describe, expect, it } from "vitest";
import { roastOn } from "./roast-on";

const line = (on: string, color: "peach" | "chocolate") => ({
  on,
  orderBy: `${on}T00:00:00Z`,
  pickupFrom: `${on}T00:00:00Z`,
  coffees: [{ slug: "a", name: "A", photo: null, look: { color, bag: null } }],
});
const shop = {
  market: { today: "2027-04-15" },
  roastDays: [2, 4],
  closedDays: [{ from: "2027-04-29", until: "2027-04-30" }],
  plan: [line("2027-04-20", "peach"), line("2027-04-22", "chocolate")],
};

describe("a month", () => {
  it("stands in weeks from Sunday on", () => {
    const { name, weeks } = weeksOf("2027-04-15", 0);
    expect(name).toBe("April 2027");
    expect(weeks[0]?.map((on) => on?.slice(8) ?? "")).toEqual(["", "", "", "", "01", "02", "03"]);
    expect(weeks).toHaveLength(5);
  });
  it("goes over the end of a year, both ways", () => {
    expect(weeksOf("2027-12-31", 1).name).toBe("January 2028");
    expect(weeksOf("2027-01-31", -1).name).toBe("December 2026");
    // The 31st has no brother in February.
    expect(weeksOf("2027-01-31", 1).name).toBe("February 2027");
  });
});

describe("the roast days", () => {
  it("have the color of what is roasted, and later ones that of the same weekday", () => {
    const days = weeksOf("2027-04-15", 0)
      .weeks.flat()
      .flatMap((on) => (on && roastOn(shop, on).roasts ? [[on, roastOn(shop, on).color]] : []));
    expect(days).toEqual([
      ["2027-04-20", "peach"],
      ["2027-04-22", "chocolate"],
      ["2027-04-27", "peach"],
      // The 29th is a day off.
    ]);
  });

  it("nothing is said about a day that is over", () => {
    expect(roastOn(shop, "2027-04-13").roasts).toBe(false);
  });
});
