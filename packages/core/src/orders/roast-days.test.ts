import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { askIfRoastedAt, type RoastRhythm, roastDays } from "./roast-days";

const d = plainDate;
const tuesday: RoastRhythm = {
  id: "tue",
  weekday: 2,
  everyWeeks: 1,
  firstOn: null,
  closes: { daysBefore: 1, at: 18 * 60 },
  pickup: { daysAfter: 1, at: 10 * 60 },
  boxesLeave: { daysAfter: 1, at: null },
  maxBags: 40,
};
const blueDoor = { weekdays: [3, 4, 5, 6, 0], daysOff: [], timeZone: "America/Chicago" };

describe("the roasts of the next weeks", () => {
  it("makes real days out of “every Tuesday”", () => {
    const days = roastDays(tuesday, blueDoor, d("2027-04-15"), d("2027-04-30"));
    expect(days.map((r) => r.roastOn)).toEqual(["2027-04-20", "2027-04-27"]);
    expect(days[0]).toEqual({
      rhythmId: "tue",
      roastOn: "2027-04-20",
      orderBy: new Date("2027-04-19T23:00:00Z"), // Mon, 6:00 pm in Chicago
      pickupFrom: new Date("2027-04-21T15:00:00Z"), // Wed, 10:00 am
      boxesLeaveAt: new Date("2027-04-21T22:00:00Z"), // Wed, 5:00 pm
      maxBags: 40,
    });
  });

  it("counts the first and the last day", () => {
    expect(roastDays(tuesday, blueDoor, d("2027-04-20"), d("2027-04-20"))).toHaveLength(1);
  });

  it("every other week, counted from the first one", () => {
    const other = { ...tuesday, everyWeeks: 2, firstOn: d("2027-04-13") };
    const days = roastDays(other, blueDoor, d("2027-04-01"), d("2027-05-31"));
    expect(days.map((r) => r.roastOn)).toEqual(["2027-04-13", "2027-04-27", "2027-05-11", "2027-05-25"]);
  });

  it("does not roast on a day off, and nobody picks up on a closed day", () => {
    const away = { ...blueDoor, daysOff: [d("2027-04-20"), d("2027-04-28")] };
    const days = roastDays(tuesday, away, d("2027-04-15"), d("2027-04-30"));
    expect(days.map((r) => r.roastOn)).toEqual(["2027-04-27"]);
    expect(days[0]?.pickupFrom).toEqual(new Date("2027-04-29T15:00:00Z")); // Thu instead of Wed
  });

  it("works for a shop that opens only on Saturdays, and for one that only ships", () => {
    const saturdays = roastDays(tuesday, { ...blueDoor, weekdays: [6] }, d("2027-04-20"), d("2027-04-20"));
    expect(saturdays[0]?.pickupFrom).toEqual(new Date("2027-04-24T15:00:00Z"));
    const mail = roastDays(tuesday, { ...blueDoor, weekdays: [] }, d("2027-04-20"), d("2027-04-20"));
    expect(mail[0]?.pickupFrom).toEqual(new Date("2027-04-21T15:00:00Z"));
  });

  it("keeps the hour on the wall when the clocks change", () => {
    const march = roastDays(tuesday, blueDoor, d("2027-03-09"), d("2027-03-16"));
    expect(march.map((r) => r.pickupFrom.toISOString())).toEqual([
      "2027-03-10T16:00:00.000Z",
      "2027-03-17T15:00:00.000Z",
    ]);
  });

  it("asks at six in the evening", () => {
    expect(askIfRoastedAt(d("2027-04-20"), "America/Chicago")).toEqual(new Date("2027-04-20T23:00:00Z"));
  });
});
