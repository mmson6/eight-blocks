import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, daysBetween, type PlainDate, plainDate } from "../shared/plain-date";
import { holds } from "../testing/holds";
import {
  daysOfRhythm,
  EVERY_WEEKS,
  giveUpOn,
  goesOnAt,
  isAfterLastDay,
  priceOfTurn,
  type RoastToCome,
  rhythmsFor,
  roastFor,
  tellAt,
} from "./rhythm";

const d = plainDate;
const CHICAGO = "America/Chicago";
const roast = (on: string, room: number | null = null): RoastToCome => ({
  id: on,
  roastOn: d(on),
  orderBy: new Date(`${addDays(d(on), -1)}T23:00:00Z`),
  room,
});

describe("daysOfRhythm", () => {
  it("goes on from any of its days (Web 12.7)", () => {
    const friday = d("2027-04-16");
    expect(daysOfRhythm(friday, 2, d("2027-04-17"), 3)).toEqual(["2027-04-30", "2027-05-14", "2027-05-28"]);
    expect(daysOfRhythm(friday, 2, friday, 1)).toEqual(["2027-04-16"]);
    expect(daysOfRhythm(friday, 4, d("2027-04-17"), 2)).toEqual(["2027-05-14", "2027-06-11"]);
    // Also backwards, when the anchor lies in the future.
    expect(daysOfRhythm(d("2027-05-28"), 2, d("2027-04-20"), 2)).toEqual(["2027-04-30", "2027-05-14"]);
  });
  it("never skips a day of its own and never starts before", async () => {
    const day = fc.integer({ min: 0, max: 900 }).map((n) => addDays(d("2026-01-01"), n));
    await holds([day, day, fc.constantFrom(...EVERY_WEEKS)], (anchor, from, every) => {
      const [first, second] = daysOfRhythm(anchor, every, from, 2) as [PlainDate, PlainDate];
      expect(first >= from).toBe(true);
      expect(daysBetween(from, first)).toBeLessThan(every * 7);
      expect(Math.abs(daysBetween(anchor, first)) % (every * 7)).toBe(0);
      expect(daysBetween(first, second)).toBe(every * 7);
    });
  });
});

describe("roastFor", () => {
  const fridays = [roast("2027-04-23"), roast("2027-04-30"), roast("2027-05-07"), roast("2027-05-14")];
  it("is the roast of that day", () => {
    expect(roastFor(d("2027-04-30"), 2, fridays)).toMatchObject({ roast: { id: "2027-04-30" } });
  });
  it("is the closest one when the shop moved it, and the earlier one of two", () => {
    const thursdays = [roast("2027-04-22"), roast("2027-04-29"), roast("2027-05-06")];
    expect(roastFor(d("2027-04-30"), 2, thursdays)).toMatchObject({ roast: { id: "2027-04-29" } });
    const both = [roast("2027-04-28"), roast("2027-05-02")];
    expect(roastFor(d("2027-04-30"), 2, both)).toMatchObject({ roast: { id: "2027-04-28" } });
  });
  it("is none when the next one belongs to another turn", () => {
    expect(roastFor(d("2027-04-30"), 1, [roast("2027-05-07")])).toEqual({ roast: null, because: "no_roast" });
    // Every two weeks a week later still would be the same distance to the next turn.
    expect(roastFor(d("2027-04-30"), 2, [roast("2027-05-07")])).toEqual({ roast: null, because: "no_roast" });
    expect(roastFor(d("2027-04-30"), 4, [roast("2027-05-07")])).toMatchObject({
      roast: { id: "2027-05-07" },
    });
  });
  it("is another one when that one is full, and says so when all are", () => {
    const full = [roast("2027-04-30", 1), roast("2027-05-04", 2)];
    expect(roastFor(d("2027-04-30"), 2, full, { quantity: 2 })).toMatchObject({
      roast: { id: "2027-05-04" },
    });
    expect(roastFor(d("2027-04-30"), 2, full, { quantity: 3 })).toEqual({
      roast: null,
      because: "roast_full",
    });
  });
  it("never gives two bags of one roast", () => {
    expect(roastFor(d("2027-04-30"), 2, fridays, { quantity: 1, after: d("2027-04-30") })).toEqual({
      roast: null,
      because: "no_roast",
    });
  });
});

describe("rhythmsFor", () => {
  const every = (first: string, step: number, count: number) =>
    Array.from({ length: count }, (_, i) => roast(addDays(d(first), i * step)));
  it("offers what the shop can keep", () => {
    expect(rhythmsFor(every("2027-04-16", 7, 4), d("2027-05-13"))).toEqual([1, 2, 4]);
    // Tuesday and Friday.
    expect(
      rhythmsFor([roast("2027-04-16"), roast("2027-04-20"), roast("2027-04-23")], d("2027-04-27")),
    ).toEqual([1, 2, 4]);
    expect(rhythmsFor(every("2027-04-16", 14, 2), d("2027-05-13"))).toEqual([2, 4]);
    expect(rhythmsFor([roast("2027-04-16")], d("2027-05-13"))).toEqual([4]);
    expect(rhythmsFor([], d("2027-05-13"))).toEqual([]);
  });
});

describe("when we say it", () => {
  it("is eight in the morning of the day before orders close, also when the clocks change", () => {
    expect(tellAt(new Date("2027-04-29T23:00:00Z"), CHICAGO).toISOString()).toBe("2027-04-28T13:00:00.000Z");
    // The clocks go forward on Sunday, March 14, 2027.
    expect(tellAt(new Date("2027-03-14T23:00:00Z"), CHICAGO).toISOString()).toBe("2027-03-13T14:00:00.000Z");
  });
  it("gives up on a day without a roast two days before, and a pause ends four days before", () => {
    expect(giveUpOn(d("2027-04-30"), CHICAGO).toISOString()).toBe("2027-04-28T13:00:00.000Z");
    expect(goesOnAt(d("2027-05-28"), CHICAGO).toISOString()).toBe("2027-05-24T13:00:00.000Z");
  });
});

describe("isAfterLastDay", () => {
  const lastDay = d("2027-05-15");
  const at = (day: string, closes: string | null) =>
    isAfterLastDay(lastDay, { day: d(day), closes: closes ? new Date(closes) : null }, CHICAGO);
  it("counts the day on which orders close, and without a roast the evening before", () => {
    expect(isAfterLastDay(null, { day: d("2030-01-01"), closes: null }, CHICAGO)).toBe(false);
    // Six in the evening of the last day itself. In London it is the day after.
    expect(at("2027-05-16", "2027-05-15T23:00:00Z")).toBe(false);
    expect(at("2027-05-16", null)).toBe(false);
    expect(at("2027-05-17", null)).toBe(true);
    // Orders close two days before that roast.
    expect(at("2027-05-17", "2027-05-15T23:00:00Z")).toBe(false);
  });
});

describe("priceOfTurn", () => {
  const each = (unit: number, shipping: number) => ({ unit: cents(unit), shipping: cents(shipping) });
  it("takes a lower price at once", () => {
    expect(priceOfTurn(each(2100, 550), each(1900, 550))).toEqual({ pays: each(1900, 550), later: null });
    expect(priceOfTurn(each(2100, 550), each(2100, 550))).toEqual({ pays: each(2100, 550), later: null });
  });
  it("takes a higher one from the next turn on, and says so", () => {
    expect(priceOfTurn(each(2100, 550), each(2300, 550))).toEqual({
      pays: each(2100, 550),
      later: each(2300, 550),
    });
    // The coffee got cheaper and the box dearer.
    expect(priceOfTurn(each(2100, 550), each(2000, 600))).toEqual({
      pays: each(2000, 550),
      later: each(2000, 600),
    });
  });
});
