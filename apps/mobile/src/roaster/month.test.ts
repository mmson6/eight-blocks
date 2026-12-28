import { describe, expect, it } from "vitest";
import { monthOf } from "./month";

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

describe("the roast days of a month", () => {
  it("stand in weeks from Sunday on", () => {
    const { name, weeks } = monthOf(shop, 0);
    expect(name).toBe("April 2027");
    expect(weeks[0]?.map((d) => d?.on.slice(8) ?? "")).toEqual(["", "", "", "", "01", "02", "03"]);
    expect(weeks).toHaveLength(5);
  });

  it("have the color of what is roasted, and later ones that of the same weekday", () => {
    const days = monthOf(shop, 0)
      .weeks.flat()
      .filter((d) => d?.roasts);
    expect(days.map((d) => [d?.on, d?.color])).toEqual([
      ["2027-04-20", "peach"],
      ["2027-04-22", "chocolate"],
      ["2027-04-27", "peach"],
      // The 29th is a day off.
    ]);
  });

  it("nothing is said about a day that is over", () => {
    const [, , third] = monthOf(shop, 0).weeks;
    expect(third?.find((d) => d?.on === "2027-04-13")?.roasts).toBe(false);
  });
});
