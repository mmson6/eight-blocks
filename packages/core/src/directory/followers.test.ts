import { describe, expect, it } from "vitest";
import { addDays, plainDate } from "../shared/plain-date";
import { dayToTell, type RoastToTell, roastToTell } from "./followers";

const day = plainDate;
const roast = (tellOn: string, ...coffees: string[]): RoastToTell => ({
  id: tellOn,
  tellOn: day(tellOn),
  coffees,
});
/** Blue Door: Guji on Tuesday, House on Thursday. */
const twice = [roast("2027-04-19", "guji"), roast("2027-04-21", "house"), roast("2027-04-26", "guji")];
/** A shop that roasts Tuesday to Saturday, the Guji only on Thursday. */
const daily = ["19", "20", "21", "22", "23", "26", "27", "28", "29", "30"].map((d) =>
  roast(`2027-04-${d}`, "blend", ...(d === "21" || d === "28" ? ["guji"] : [])),
);

describe("roastToTell", () => {
  const hears = (
    roastDays: number,
    roasts: RoastToTell[],
    bought: string[],
    from = "2027-04-19",
    days = 14,
    last: string | null = null,
  ): string[] => {
    let lastToldOn = last === null ? null : day(last);
    const told: string[] = [];
    for (let i = 0; i < days; i++) {
      const today = addDays(day(from), i);
      const id = roastToTell({ today, roastDays, roasts, bought, lastToldOn });
      if (id) {
        told.push(id);
        lastToldOn = today;
      }
    }
    return told;
  };

  it("says it before each roast, when there are one or two a week", () => {
    expect(hears(2, twice, [], "2027-04-19", 7)).toEqual(["2027-04-19", "2027-04-21"]);
  });
  it("says it once a week, when a shop roasts every day", () => {
    expect(hears(5, daily, [])).toEqual(["2027-04-19", "2027-04-26"]);
  });
  it("waits for the day with a coffee they have bought", () => {
    expect(hears(5, daily, ["guji"])).toEqual(["2027-04-21", "2027-04-28"]);
  });
  it("waits for the last roast of a coffee, which nobody can order after that", () => {
    const friday = daily.map((r) => (r.id === "2027-04-23" ? { ...r, isLastOfOne: true } : r));
    expect(hears(5, friday, ["guji"])).toEqual(["2027-04-23", "2027-04-30"]);
  });
  it("does not say it again before a week has passed", () => {
    expect(hears(5, daily, [], "2027-04-19", 5, "2027-04-15")).toEqual(["2027-04-22"]);
  });
  it("is quiet on all other days", () => {
    const sunday = { today: day("2027-04-18"), roastDays: 2, bought: [], lastToldOn: null };
    expect(roastToTell({ ...sunday, roasts: twice })).toBeNull();
    expect(roastToTell({ ...sunday, roasts: [] })).toBeNull();
  });
});

describe("dayToTell", () => {
  it("is the last day to order, or the day before when orders close in the morning", () => {
    expect(dayToTell({ on: day("2027-04-19"), hour: 18 })).toBe("2027-04-19");
    expect(dayToTell({ on: day("2027-04-20"), hour: 8 })).toBe("2027-04-19");
  });
});
