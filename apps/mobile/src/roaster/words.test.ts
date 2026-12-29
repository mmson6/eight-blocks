import { describe, expect, it } from "vitest";
import { dayOnPin } from "./pins";
import { openText, walkText } from "./words";

const shop = {
  timeZone: "America/Chicago",
  hours: [3, 4, 5, 6, 0].map((weekday) => ({ weekday, opens: 8 * 60, closes: 15 * 60 })),
  closedDays: [] as { from: string; until: string }[],
};
// Thursday, April 15, 2027
const at = (time: string) => new Date(`2027-04-15T${time}:00-05:00`);

describe("whether a shop is open", () => {
  it("is said by the clock of the shop", () => {
    expect(openText(shop, at("09:41"))).toBe("Open until 3:00 pm");
    expect(openText(shop, at("07:10"))).toBe("Opens at 8:00 am");
    expect(openText(shop, at("16:00"))).toBe("Opens Friday at 8:00 am");
  });

  it("a day off counts more than the usual hours", () => {
    const closedDays = [{ from: "2027-04-15", until: "2027-04-18" }];
    expect(openText({ ...shop, closedDays }, at("09:41"))).toBe("Closed today. Opens Wednesday at 8:00 am");
    // On the evening before, and for longer than a week. A weekday alone would be the wrong week.
    const away = [{ from: "2027-04-16", until: "2027-04-25" }];
    expect(openText({ ...shop, closedDays: away }, at("16:00"))).toBe("Opens Wed, Apr 28 at 8:00 am");
  });

  it("nothing is said where nobody told us the hours", () => {
    expect(openText({ ...shop, hours: [] }, at("09:41"))).toBeNull();
  });
});

describe("the words around a map", () => {
  it("a walk is said in minutes, and a longer way in miles", () => {
    expect(walkText(0.8)).toBe("16 min walk");
    expect(walkText(3.1)).toBe("3.1 mi");
  });

  it("a pin says the day of the next roast, and a date if it is later than a week", () => {
    expect(
      ["2027-04-15", "2027-04-16", "2027-04-20", "2027-04-22"].map((d) => dayOnPin(d, "2027-04-15")),
    ).toEqual(["Today", "Tomorrow", "Tue", "Apr 22"]);
  });
});
