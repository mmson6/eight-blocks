import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readHours } from "./hours-text";

const at = (hour: number, minute = 0) => hour * 60 + minute;
/** "Mon 7:00-14:00" for each day, to read a result at once. */
const short = (text: string): string[] =>
  readHours(text).hours.map((h) => {
    const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
    return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][h.weekday]} ${clock(h.opens)}-${clock(h.closes)}`;
  });

describe("readHours", () => {
  it("reads ranges of days, with and without am and pm", () => {
    expect(short("Tue-Fri 7:30-15:30; Sat-Sun 8:00-17:00")).toEqual([
      "Tue 7:30-15:30",
      "Wed 7:30-15:30",
      "Thu 7:30-15:30",
      "Fri 7:30-15:30",
      "Sat 8:00-17:00",
      "Sun 8:00-17:00",
    ]);
    expect(short("Mon-Fri 6AM-8PM; Sat 7AM-8PM; Sun 8AM-7PM")).toHaveLength(7);
    expect(readHours("Daily 7:00-20:30").hours).toHaveLength(7);
    expect(short("Tue 12pm-5pm")).toEqual(["Tue 12:00-17:00"]);
  });

  it("reads what our own pages write", () => {
    expect(short("Wed to Fri, 7:00 am to 4:00 pm\nSat and Sun, 8:00 am to 3:00 pm")).toEqual([
      "Wed 7:00-16:00",
      "Thu 7:00-16:00",
      "Fri 7:00-16:00",
      "Sat 8:00-15:00",
      "Sun 8:00-15:00",
    ]);
    expect(short("Mon–Fri 7:00 am–4:00 pm, Sat–Sun 8:00 am–3:00 pm")).toHaveLength(7);
    expect(short("Every day, 7:00 am to 11:00 am and 1:00 pm to 5:00 pm")).toHaveLength(14);
  });

  it("goes around the end of the week, and leaves closed days out", () => {
    expect(short("Wed-Mon 8am-3pm; closed Tue")).toEqual([
      "Mon 8:00-15:00",
      "Wed 8:00-15:00",
      "Thu 8:00-15:00",
      "Fri 8:00-15:00",
      "Sat 8:00-15:00",
      "Sun 8:00-15:00",
    ]);
    expect(short("Mon closed, Tue 9am-1pm")).toEqual(["Tue 9:00-13:00"]);
  });

  it("knows the half of the day from the other end", () => {
    expect(short("Mon 7-3pm")).toEqual(["Mon 7:00-15:00"]);
    expect(short("Mon 1-5pm")).toEqual(["Mon 13:00-17:00"]);
    expect(short("Mon 9-12pm")).toEqual(["Mon 9:00-12:00"]);
    expect(short("Mon 7:00-4:00")).toEqual(["Mon 7:00-16:00"]);
    expect(short("Fri 6am-noon")).toEqual(["Fri 6:00-12:00"]);
  });

  it.each([
    ["Mon 7am-noon", "Mon 7:00-12:00"],
    ["Mon noon-5pm", "Mon 12:00-17:00"],
    ["Mon 12-5pm", "Mon 12:00-17:00"],
    ["Fri 5pm-midnight", "Fri 17:00-24:00"],
    ["Fri 5pm-12:00am", "Fri 17:00-24:00"],
    ["Fri 6-11am", "Fri 6:00-11:00"],
    ["Fri 7am-3", "Fri 7:00-15:00"],
    ["Fri 7 a.m. until 3 p.m.", "Fri 7:00-15:00"],
    ["Fridays, open from 7 to 3", "Fri 7:00-15:00"],
    ["Every day 24:00-7:00 or Fri 7:00-9:00", "Fri 7:00-9:00"],
  ])("reads %s", (text, line) => {
    expect(short(text)).toContain(line);
  });

  it("does not make up hours: no day, no end, or an end before the beginning", () => {
    expect(readHours("7am-3pm")).toMatchObject({ hours: [], unclear: "7am-3pm" });
    expect(readHours("Mon 7am")).toMatchObject({ hours: [], unclear: "Mon 7am" });
    expect(readHours("Mon 8pm-6pm").hours).toEqual([]);
    expect(readHours("Mon 7am-3pm, Tue 9am")).toMatchObject({ unclear: "a time without its end" });
    expect(readHours("")).toEqual({ hours: [], unclear: null });
  });

  it("closed in front of its days, and behind them", () => {
    expect(short("Closed Mon, Tue; Wed 7am-3pm")).toEqual(["Wed 7:00-15:00"]);
    expect(short("Closed Mon & Tue, Wed 7am-3pm")).toEqual(["Wed 7:00-15:00"]);
    expect(short("Mon Tue closed, Wed 7am-3pm")).toEqual(["Wed 7:00-15:00"]);
    expect(short("Mon-Tue 9am-5pm, closed Wed-Fri, Sat 9am-1pm")).toEqual([
      "Mon 9:00-17:00",
      "Tue 9:00-17:00",
      "Sat 9:00-13:00",
    ]);
  });

  it("says what it could not read, and what the text says is missing", () => {
    expect(readHours("varies by cafe (several locations)")).toEqual({
      hours: [],
      unclear: "varies by cafe; several locations",
    });
    expect(readHours("Mon-Wed 7AM-6PM; Thu-Sat 7AM-8PM (Sunday not captured)")).toMatchObject({
      unclear: "Sunday not captured",
    });
    expect(readHours("Mon-Fri 9am-4pm").unclear).toBeNull();
    expect(readHours("").unclear).toBeNull();
  });

  it("reads every line of the list we collected, except two that name no hours", () => {
    const file = readFileSync(
      new URL("../../../../data/chicagoland_roasteries_2026-11-12.csv", import.meta.url),
      "utf8",
    );
    const lines = file
      .split("\n")
      .slice(1)
      .map((row) => [...row.matchAll(/(?:"([^"]*)"|([^,"]*))(?:,|\r?$)/g)][9])
      .map((m) => m?.[1] ?? m?.[2] ?? "")
      .filter((text) => text !== "" && !text.startsWith("varies"));
    expect(lines.length).toBeGreaterThan(25);
    for (const line of lines) {
      const { hours } = readHours(line);
      expect(hours.length, line).toBeGreaterThan(0);
      for (const h of hours) {
        expect(h.opens, line).toBeGreaterThanOrEqual(at(5));
        expect(h.closes, line).toBeLessThanOrEqual(at(21));
      }
    }
  });
});
