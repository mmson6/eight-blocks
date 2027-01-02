import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, daysBetween, type PlainDate, plainDate } from "../shared/plain-date";
import { holds } from "../testing/holds";
import {
  agreedFor,
  canComeOn,
  daysOfRhythm,
  EVERY_WEEKS,
  firstAfterBreak,
  giveUpOn,
  goesOnAt,
  isAfterLastDay,
  knownUntil,
  likelyDay,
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
  it("waits for a closer one, as long as nobody knows the roasts of those days yet", () => {
    // Thursday evening, and the plan of the shop reaches until May 13. Four weeks after Friday is one day later.
    const until = knownUntil(d("2027-04-15"));
    expect(until).toBe("2027-05-12");
    const known = [...fridays.slice(0, 3)];
    expect(roastFor(d("2027-05-14"), 4, known)).toMatchObject({ roast: { id: "2027-05-07" } });
    expect(roastFor(d("2027-05-14"), 4, known, { quantity: 1, until }).roast).toBeNull();
    // The one of that very day is right, however far away it is.
    expect(roastFor(d("2027-05-14"), 4, fridays, { quantity: 1, until })).toMatchObject({
      roast: { id: "2027-05-14" },
    });
    // The shop roasts on Saturdays since then. The day before is far away, and the day after is not in the plan yet.
    const saturdays = [roast("2027-05-01"), roast("2027-05-08")];
    const on = (until: string) => roastFor(d("2027-05-14"), 4, saturdays, { quantity: 1, until: d(until) });
    expect(on("2027-05-14").roast).toBeNull();
    expect(on("2027-05-19")).toMatchObject({ roast: { id: "2027-05-08" } });
  });
  it("never gives two bags of one roast", () => {
    expect(roastFor(d("2027-04-30"), 2, fridays, { quantity: 1, after: d("2027-04-30") })).toEqual({
      roast: null,
      because: "no_roast",
    });
  });
});

describe("canComeOn", () => {
  // Orders for Friday close on Thursday, 6:00 pm in Chicago.
  const friday = { day: d("2027-04-30"), closes: new Date("2027-04-29T23:00:00Z") };
  const away = (backOn: string | null) => ({ why: "shop_away" as const, backOn: backOn ? d(backOn) : null });
  it("a shop that is back before orders close can bring it", () => {
    expect(canComeOn(friday, away("2027-04-28"), CHICAGO)).toBe(true);
    expect(canComeOn(friday, away("2027-04-29"), CHICAGO)).toBe(true);
    expect(canComeOn(friday, away("2027-04-30"), CHICAGO)).toBe(false);
    expect(canComeOn(friday, away(null), CHICAGO)).toBe(false);
    // Orders close at six in the morning of the roast, and they are back at eight.
    const early = { day: friday.day, closes: new Date("2027-04-30T11:00:00Z") };
    expect(canComeOn(early, away("2027-04-30"), CHICAGO)).toBe(false);
    // Nobody knows the roast yet.
    const later = { day: d("2027-05-28"), closes: null };
    expect(canComeOn(later, away("2027-05-27"), CHICAGO)).toBe(true);
    expect(canComeOn(later, away("2027-05-28"), CHICAGO)).toBe(false);
  });
  it("what is set aside comes if they are back for the roast, and nothing comes from a coffee that is over", () => {
    const two = { day: d("2027-05-01"), closes: friday.closes };
    expect(canComeOn(two, away("2027-04-30"), CHICAGO)).toBe(false);
    expect(canComeOn(two, away("2027-04-30"), CHICAGO, true)).toBe(true);
    for (const why of ["gone", "way"] as const) {
      expect(canComeOn(friday, { why, backOn: null }, CHICAGO)).toBe(false);
      expect(canComeOn(friday, { why, backOn: null }, CHICAGO, true)).toBe(true);
    }
    expect(canComeOn(friday, { why: "sold_out", backOn: null }, CHICAGO)).toBe(true);
  });
});

describe("likelyDay", () => {
  const tuesdays = [roast("2027-04-27"), roast("2027-05-04"), roast("2027-05-11"), roast("2027-05-18")];
  it("is a day on which this shop roasts now, and the closest one", () => {
    // They began on a Friday, and since then it roasts on Tuesdays.
    for (const every of EVERY_WEEKS) expect(likelyDay(d("2027-05-28"), every, tuesdays)).toBe("2027-05-25");
    // Next week is still on the old day.
    expect(likelyDay(d("2027-05-28"), 2, [roast("2027-04-23"), ...tuesdays.slice(1)])).toBe("2027-05-25");
    // Two that are equally far: the earlier one.
    expect(likelyDay(d("2027-05-28"), 2, [roast("2027-05-03"), roast("2027-05-08")])).toBe("2027-05-29");
    expect(likelyDay(d("2027-05-28"), 2, [roast("2027-05-05"), roast("2027-05-09")])).toBe("2027-05-26");
    // One roast was moved to a Thursday. The others are on Fridays.
    const fridays = [roast("2027-04-23"), roast("2027-04-29"), roast("2027-05-07")];
    expect(likelyDay(d("2027-05-28"), 2, fridays)).toBe("2027-05-28");
    expect(likelyDay(d("2027-05-28"), 2, [])).toBe("2027-05-28");
  });
  it("after a break of the shop it is one, too", () => {
    const r = { anchor: d("2027-04-16"), everyWeeks: 2 as const };
    const away = { why: "shop_away" as const, backOn: d("2027-05-20") };
    expect(firstAfterBreak(r, away, tuesdays)).toBe("2027-05-25");
    // But never one that falls into the break.
    expect(firstAfterBreak(r, { ...away, backOn: d("2027-05-26") }, tuesdays)).toBe("2027-05-28");
    expect(firstAfterBreak(r, { why: null, backOn: null }, tuesdays)).toBeNull();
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
  it("counts a higher one that was said for the turns after that letter, and not for the one in it", () => {
    const r = { agreed: each(2100, 550), next: { ...each(2300, 550), after: d("2027-04-30") } };
    expect(agreedFor(r, d("2027-04-30"))).toEqual(each(2100, 550));
    for (const on of [d("2027-05-14"), null]) expect(agreedFor(r, on)).toMatchObject(each(2300, 550));
  });
});
