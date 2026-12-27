import { describe, expect, it } from "vitest";
import { calendarFile } from "./calendar-file";

const file = (title: string) =>
  calendarFile({
    name: "Blue Door Roasters, plan ahead",
    host: "eightblocks.market",
    at: new Date("2027-04-15T14:12:00Z"),
    days: [{ on: "2027-04-30", title, key: "blue-door order Brazil", url: "https://eightblocks.market/a" }],
  });

describe("the calendar file", () => {
  it("has a whole day, ends on the next one, and never blocks it", () => {
    const text = file("Order green: Brazil");
    expect(text).toContain("DTSTART;VALUE=DATE:20270430\r\nDTEND;VALUE=DATE:20270501\r\n");
    expect(text).toContain("TRANSP:TRANSPARENT");
    expect(text).toContain("DTSTAMP:20270415T141200Z");
    expect(text).toContain("X-WR-CALNAME:Blue Door Roasters\\, plan ahead");
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
  it("keeps the same name for the same thing, so a calendar moves it", () => {
    expect(file("a").match(/UID:.*/)?.[0]).toBe(file("b").match(/UID:.*/)?.[0]);
  });
  it("breaks long lines after 75 bytes, also with letters of several bytes", () => {
    const long = `Order green: ${"Café São João, ".repeat(12)}`;
    const text = file(long);
    for (const line of text.split("\r\n"))
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(text.replace(/\r\n /g, "")).toContain(long.replace(/,/g, "\\,"));
  });
});
