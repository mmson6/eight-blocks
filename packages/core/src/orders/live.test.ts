import { describe, expect, it } from "vitest";
import { atLocal } from "../shared/local-time";
import { plainDate } from "../shared/plain-date";
import type { OtherDay } from "./hold";
import { doorFace, firstLiveDay, liveFrom, liveLater, liveShows } from "./live";

const ZONE = "America/Chicago";
/** Wednesday, April 21, 2027, and the days around it. */
const at = (hour: string, day = "2027-04-21") => {
  const [h = 0, m = 0] = hour.split(":").map(Number);
  return atLocal(plainDate(day), h * 60 + m, ZONE);
};
const other = (o: Partial<OtherDay>): OtherDay => ({
  day: plainDate("2027-04-21"),
  isClosed: false,
  opens: null,
  closes: null,
  note: null,
  ...o,
});
/** From Tuesday to Saturday. On Thursday there is a break at noon. */
const shopWith = (otherDays: readonly OtherDay[] = []) => ({
  timeZone: ZONE,
  daysOff: [],
  otherDays,
  hours: [
    ...[2, 3, 5, 6].map((weekday) => ({ weekday, opens: 480, closes: 900 })),
    { weekday: 4, opens: 480, closes: 720 },
    { weekday: 4, opens: 900, closes: 1080 },
  ],
});
const shop = shopWith();
const quiet = { state: "quiet", at: null, opensAt: null } as const;

describe("the order on the lock screen", () => {
  it("says until when, and by itself that the shop is closed and when it opens again", () => {
    expect(liveShows(shop, quiet, at("10:09"))).toEqual({
      now: { says: "ready", until: at("15:00") },
      turns: at("15:00"),
      next: { says: "closed", opens: at("8:00", "2027-04-22") },
    });
  });

  it("knows a break at noon", () => {
    const thursday = (hour: string) => liveShows(shop, quiet, at(hour, "2027-04-22"));
    expect(thursday("9:00").next).toEqual({ says: "opens", at: at("15:00", "2027-04-22"), again: true });
    expect(thursday("12:30")).toEqual({
      now: { says: "opens", at: at("15:00", "2027-04-22"), again: true },
      turns: at("15:00", "2027-04-22"),
      next: { says: "ready", until: at("18:00", "2027-04-22") },
    });
    expect(thursday("7:20").now).toEqual({ says: "opens", at: at("8:00", "2027-04-22"), again: false });
  });

  it("follows other hours on one day", () => {
    const early = shopWith([other({ closes: 780 })]);
    expect(doorFace(early, at("11:00"))).toEqual({ says: "ready", until: at("13:00") });
    expect(doorFace(shopWith([other({ isClosed: true })]), at("11:00"))).toEqual({
      says: "closed",
      opens: at("8:00", "2027-04-22"),
    });
  });

  it("never says longer than is true that somebody is on their way", () => {
    const told = { state: "told", at: at("10:12"), opensAt: null } as const;
    expect(liveShows(shop, told, at("10:13"))).toEqual({
      now: { says: "told" },
      turns: at("10:15"),
      next: { says: "say_name" },
    });
    expect(liveShows(shop, { ...told, state: "seen" }, at("10:13")).next).toEqual({ says: "say_name" });
    const name = liveShows(shop, { ...told, state: "say_name" }, at("10:16"));
    expect([name.turns, name.next]).toEqual([at("10:32"), { says: "ready", until: at("15:00") }]);
    expect(liveShows(shop, { ...told, state: "not_here" }, at("10:14")).now).toEqual({
      says: "not_here",
      until: at("15:00"),
    });
    const soon = { state: "opens_soon", at: at("8:02"), opensAt: at("8:07") } as const;
    expect(liveShows(shop, soon, at("8:03"))).toMatchObject({
      now: { says: "opens_soon", at: at("8:07") },
      turns: at("8:10"),
    });
  });

  it("names the new hour when the shop needs longer", () => {
    expect(liveLater(shop, at("13:00"))).toEqual({
      now: { says: "later", at: at("13:00") },
      turns: at("13:00"),
      next: { says: "ready", until: at("15:00") },
    });
  });

  it("appears on the first day on which the shop is still open for half an hour", () => {
    expect(firstLiveDay(shop, at("9:30"))).toBe("2027-04-21");
    expect(firstLiveDay(shop, at("14:30"))).toBe("2027-04-21");
    expect(firstLiveDay(shop, at("14:31"))).toBe("2027-04-22");
    // Saturday evening: Sunday and Monday are closed.
    expect(firstLiveDay(shop, at("18:30", "2027-04-24"))).toBe("2027-04-27");
    expect(firstLiveDay({ ...shop, hours: [] }, at("9:30"))).toBeNull();
  });

  it("appears with the first hour, and not before seven", () => {
    expect(liveFrom(shop, plainDate("2027-04-21"))).toEqual(at("8:00"));
    const baker = { ...shop, hours: [{ weekday: 3, opens: 330, closes: 900 }] };
    expect(liveFrom(baker, plainDate("2027-04-21"))).toEqual(at("7:00"));
    expect(liveFrom(shop, plainDate("2027-04-25"))).toBeNull();
  });
});
