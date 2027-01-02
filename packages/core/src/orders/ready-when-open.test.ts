import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import type { OtherDay } from "./hold";
import { readyWhenOpen } from "./ready-when-open";

// Blue Door is open from Wednesday to Sunday, 8:00 am to 3:00 pm, and on Saturday until 9:30. Its roast of Tuesday is ready on Wednesday at ten.
const [WED, THU, FRI, SAT] = ["2027-04-21", "2027-04-22", "2027-04-23", "2027-04-24"].map(plainDate) as [
  ReturnType<typeof plainDate>,
  ReturnType<typeof plainDate>,
  ReturnType<typeof plainDate>,
  ReturnType<typeof plainDate>,
];
const at = (day: string, time: string) => new Date(`${day}T${time}:00-05:00`);
const other = (day: typeof WED, o: Partial<OtherDay> = {}): OtherDay => ({
  day,
  isClosed: false,
  opens: null,
  closes: null,
  note: null,
  ...o,
});
const shop = (...otherDays: OtherDay[]) => ({
  timeZone: "America/Chicago",
  hours: [3, 4, 5, 6, 0].map((weekday) => ({ weekday, opens: 480, closes: weekday === 6 ? 570 : 900 })),
  daysOff: [],
  otherDays,
});
const ready = (...days: OtherDay[]) => readyWhenOpen(shop(...days), at(WED, "10:00")).toISOString();
const is = (day: string, time: string) => at(day, time).toISOString();

describe("bags that would be ready while the door is closed", () => {
  it("are ready at the same hour on the next day on which it is open", () => {
    expect(ready()).toBe(is(WED, "10:00"));
    const closed = (day: typeof WED) => other(day, { isClosed: true });
    expect(ready(closed(WED))).toBe(is(THU, "10:00"));
    expect(ready(closed(WED), closed(THU))).toBe(is(FRI, "10:00"));
    // On Saturday the door closes before ten.
    expect(ready(closed(WED), closed(THU), closed(FRI))).toBe(is(SAT, "09:00"));
    // Another day than the one it is about.
    expect(ready(closed(THU))).toBe(is(WED, "10:00"));
  });
  it("wait for an hour after the door opens, or for the next day if it closes before", () => {
    expect(ready(other(WED, { opens: 720 }))).toBe(is(WED, "13:00"));
    expect(ready(other(WED, { opens: 540 }))).toBe(is(WED, "10:00"));
    expect(ready(other(WED, { closes: 780 }))).toBe(is(WED, "10:00"));
    expect(ready(other(WED, { closes: 600 }))).toBe(is(THU, "10:00"));
    // Open for so short a time that nobody gets them out.
    expect(ready(other(WED, { opens: 850 }))).toBe(is(THU, "10:00"));
    // The roast day says four in the afternoon, and the door closes at three, every week. Nobody is sent there.
    expect(readyWhenOpen(shop(), at(WED, "16:00"))).toEqual(at(THU, "09:00"));
  });
  it("stay as they are with only a sentence, and in a shop without a door", () => {
    expect(ready(other(WED, { note: "Live music at noon" }))).toBe(is(WED, "10:00"));
    const noDoor = { ...shop(other(WED, { isClosed: true })), hours: [] };
    expect(readyWhenOpen(noDoor, at(WED, "10:00"))).toEqual(at(WED, "10:00"));
  });
});
