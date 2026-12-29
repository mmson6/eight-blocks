import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import type { Door } from "./hold";
import { newTimes } from "./new-times";

const zone = "America/Chicago";
/** Wednesday to Sunday, 8:00 am to 3:00 pm. */
const door: Door & { timeZone: string } = {
  hours: [0, 3, 4, 5, 6].map((weekday) => ({ weekday, opens: 480, closes: 900 })),
  daysOff: [],
  otherDays: [],
  timeZone: zone,
};
const at = (text: string) => new Date(`${text}-05:00`);
const said = (dates: readonly Date[]) =>
  dates.map((d) =>
    d.toLocaleString("en-US", { timeZone: zone, weekday: "short", hour: "numeric", minute: "2-digit" }),
  );

describe("hours that a shop can promise for bags that are late", () => {
  it("offers an hour, a later one, and tomorrow", () => {
    expect(said(newTimes(door, at("2027-04-23T10:20:00")))).toEqual([
      "Fri 11:30 AM",
      "Fri 1:00 PM",
      "Sat 8:00 AM",
    ]);
  });
  it("never offers an hour at which the door is closed, or closes in a moment", () => {
    expect(said(newTimes(door, at("2027-04-23T13:10:00")))).toEqual(["Fri 2:30 PM", "Sat 8:00 AM"]);
    expect(said(newTimes(door, at("2027-04-23T14:10:00")))).toEqual(["Sat 8:00 AM"]);
    const early = {
      ...door,
      otherDays: [
        { day: plainDate("2027-04-23"), isClosed: false, opens: null, closes: 720, note: "The power is out" },
      ],
    };
    expect(said(newTimes(early, at("2027-04-23T10:20:00")))).toEqual(["Fri 11:30 AM", "Sat 8:00 AM"]);
  });
  it("begins with the door in the morning, and skips days on which nobody is there", () => {
    expect(said(newTimes(door, at("2027-04-23T05:10:00")))[0]).toBe("Fri 8:00 AM");
    // Sunday evening: the shop opens again on Wednesday, and that is too far away for a promise.
    expect(newTimes(door, at("2027-04-25T16:00:00"))).toEqual([]);
  });
});
