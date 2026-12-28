import { afterEach, describe, expect, it, vi } from "vitest";
import { atLocal, localTime } from "./local-time";
import { plainDate } from "./plain-date";

describe("the clock on the wall", () => {
  afterEach(() => void vi.restoreAllMocks());

  it("says what it shows in that city, across midnight and the change of the clocks", () => {
    expect(localTime(new Date("2027-04-16T03:59:00Z"), "America/Chicago")).toEqual({
      day: "2027-04-15",
      minutes: 22 * 60 + 59,
    });
    expect(localTime(new Date("2027-01-15T12:00:00Z"), "America/Chicago").minutes).toBe(6 * 60);
    expect(atLocal(plainDate("2027-03-14"), 8 * 60, "America/Chicago").toISOString()).toBe(
      "2027-03-14T13:00:00.000Z",
    );
  });

  it("makes one formatter for a time zone, however many coffees ask", () => {
    const made = vi.spyOn(Intl, "DateTimeFormat");
    for (let i = 0; i < 300; i++) localTime(new Date(1_800_000_000_000 + i * 60_000), "America/Denver");
    expect(made).toHaveBeenCalledTimes(1);
  });
});
