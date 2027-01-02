import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { holdLonger, holdUntil, nextOpenDay, type OpenDays, wasOpen } from "./hold";

const day = plainDate;
/** Wednesday to Sunday, as on Web 8.7. */
const blueDoor: OpenDays = { weekdays: [0, 3, 4, 5, 6], daysOff: [] };
const saturdays: OpenDays = { weekdays: [6], daysOff: [] };

describe("holdUntil", () => {
  it("gives two chances at a shop that opens only on Saturdays", () => {
    expect(holdUntil(day("2027-04-21"), 7, saturdays)).toBe("2027-05-01"); // Apr 24 and May 1
    expect(holdUntil(day("2027-04-24"), 7, saturdays)).toBe("2027-05-01");
  });
  it("does not count days off", () => {
    const memorialDay = { ...blueDoor, daysOff: ["2027-05-31", "2027-06-01", "2027-06-02"].map(day) };
    expect(holdUntil(day("2027-05-28"), 7, memorialDay)).toBe("2027-06-09");
  });
});

describe("holdLonger", () => {
  it("adds two days on which somebody is there", () => {
    expect(holdLonger(day("2027-04-28"), 2, blueDoor)).toBe("2027-04-30"); // as on App 5.12
    expect(holdLonger(day("2027-05-02"), 2, blueDoor)).toBe("2027-05-06"); // Sunday, then Wednesday and Thursday
    expect(holdLonger(day("2027-05-01"), 2, saturdays)).toBe("2027-05-15");
  });
});

describe("wasOpen", () => {
  it("knows whether somebody can have stood before a closed door since the bag was ready", () => {
    const hours = [3, 4].map((weekday) => ({ weekday, opens: 480, closes: 900 }));
    const shop = { timeZone: "America/Chicago", hours, daysOff: [day("2027-04-22")], otherDays: [] };
    const at = (time: string) => new Date(`2027-04-${time}:00-05:00`);
    // Ready on Wednesday at three, when the door closes, and the next day is off.
    expect(wasOpen(shop, at("21T14:00"), at("21T22:00"))).toBe(true);
    expect(wasOpen(shop, at("21T15:00"), at("22T22:00"))).toBe(false);
  });
});

describe("nextOpenDay", () => {
  it("refuses a shop without any open day", () => {
    expect(() => nextOpenDay(day("2027-04-21"), { weekdays: [], daysOff: [] })).toThrow(/no open day/);
  });
});
