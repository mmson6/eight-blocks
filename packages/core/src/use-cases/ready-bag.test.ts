import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { openToday } from "./lists";
import { closedDaysOf, type MenuShop } from "./menu";
import { leaves, opensNext, shelfPromise } from "./price-bag";

// When somebody can get a bag that stands on the shelf. The shop has an hour to put it aside, and somebody has to be there in that hour.

const window = (weekday: number, opens: number, closes: number) => ({
  weekday,
  opens: opens * 60,
  closes: closes * 60,
});
const shopWith = (hours: ReturnType<typeof window>[], daysOff: string[] = []) =>
  ({
    timeZone: "America/Chicago",
    hours,
    daysOff: daysOff.map(plainDate),
    otherDays: [],
  }) as unknown as MenuShop;
/** Wednesday to Sunday, 8 to 3. */
const blueDoor = shopWith([3, 4, 5, 6, 0].map((d) => window(d, 8, 15)));
/** Open again in the evening. */
const twice = shopWith([3, 4].flatMap((d) => [window(d, 8, 12), window(d, 15, 18)]));
// Wednesday, April 21, 2027
const at = (time: string, day = "2027-04-21") => new Date(`${day}T${time}:00-05:00`);

describe("a ready bag", () => {
  it.each([
    ["while the door is open: at once", blueDoor, "10:00", at("10:00")],
    ["an hour before it closes: still at once", blueDoor, "14:00", at("14:00")],
    ["in the last hour: the next morning", blueDoor, "14:01", at("08:00", "2027-04-22")],
    ["in the evening: the next morning", blueDoor, "20:00", at("08:00", "2027-04-22")],
    ["before the break at noon: after it", twice, "11:30", at("15:00")],
    [
      "before a day off: the day after it",
      shopWith([...blueDoor.hours], ["2027-04-22"]),
      "14:30",
      at("08:00", "2027-04-23"),
    ],
  ])("%s", (_, shop, now, expected) => {
    expect(opensNext(shop, at(now))).toEqual(expected);
    expect(shelfPromise(shop, at(now)).getTime() - expected.getTime()).toBe(60 * 60_000);
  });

  it.each([
    ["on Saturday: on Monday is nobody there, so on Wednesday", null, "2027-04-24", "2027-04-28"],
    ["on Wednesday: the next day", null, "2027-04-21", "2027-04-22"],
    [
      "its roast leaves the day after Saturday: on Monday",
      at("17:00", "2027-04-25"),
      "2027-04-21",
      "2027-04-26",
    ],
    ["the day after is a holiday of the mail", at("17:00", "2027-05-31"), "2027-05-28", "2027-06-01"],
    ["before a month without anybody there: after it", null, "2027-06-02", "2027-07-01"],
  ])("by mail, %s", (_, roast, today, expected) => {
    const mailHolidays = [plainDate("2027-05-31")];
    const june = Array.from({ length: 28 }, (_, i) => `2027-06-${String(i + 3).padStart(2, "0")}`);
    const shop = shopWith([...blueDoor.hours], june);
    expect(leaves(shop, roast, plainDate(today), { mailHolidays })).toBe(expected);
  });

  it("the page says until when, and nothing where that would send somebody to a closed door", () => {
    expect(openToday(blueDoor, at("07:00"))).toMatchObject({ until: at("15:00"), afterBreak: false });
    expect(openToday(blueDoor, at("14:00"))).toMatchObject({ until: at("15:00"), afterBreak: false });
    expect(openToday(blueDoor, at("14:01"))).toBeNull();
    expect(openToday(twice, at("11:30"))).toMatchObject({ from: at("15:00"), afterBreak: true });
    expect(openToday(twice, at("15:10"))).toMatchObject({ until: at("18:00"), afterBreak: false });
    expect(openToday(shopWith([...blueDoor.hours], ["2027-04-21"]), at("10:00"))).toBeNull();
  });
});

it("days off in a row are one line on a page", () => {
  const days = ["2027-05-31", "2027-04-22", "2027-04-23", "2027-04-22", "2027-06-01"];
  expect(closedDaysOf(shopWith([], days))).toEqual([
    { from: "2027-04-22", until: "2027-04-23" },
    { from: "2027-05-31", until: "2027-06-01" },
  ]);
});
