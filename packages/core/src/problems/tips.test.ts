import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { type BagToBrew, tipsFor } from "./tips";

const today = plainDate("2027-04-19");
const beans: BagToBrew = { ground: false, today, bestFrom: null };

describe("a tip before the refund", () => {
  it("is about the grinder, the water and the calendar", () => {
    expect(tipsFor("too_sour", { ...beans, bestFrom: plainDate("2027-04-23") })).toEqual([
      "grind_finer",
      "hotter_water",
      "wait",
    ]);
    expect(tipsFor("too_bitter", beans)).toEqual(["grind_coarser", "cooler_water", "stop_in_time"]);
  });

  it("leaves out what cannot be done with this bag", () => {
    expect(tipsFor("too_sour", { ...beans, ground: true, bestFrom: today })).toEqual(["hotter_water"]);
    expect(tipsFor("too_light", { ...beans, ground: true })).toEqual(["more_coffee"]);
  });

  it("does not try to talk anybody into a dark roast, or an old one", () => {
    expect(tipsFor("too_dark", beans)).toEqual([]);
    expect(tipsFor("tasted_old", beans)).toEqual([]);
  });
});
