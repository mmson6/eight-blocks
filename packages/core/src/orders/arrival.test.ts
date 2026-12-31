import { describe, expect, it } from "vitest";
import { atLocal } from "../shared/local-time";
import { plainDate } from "../shared/plain-date";
import { arrival, leftLate, mailTakesIt, mayChooseFrom, stillArrives } from "./arrival";

const day = plainDate;
const near = { min: 1, max: 2 }; // Blue Door, to Chicago
const usual = { min: 2, max: 3 }; // Cedar & Sons

describe("when a box arrives", () => {
  it.each([
    ["2027-04-16", usual, "2027-04-19", "2027-04-20"], // Dana's two bags (2.7, 5.2)
    ["2027-04-23", usual, "2027-04-26", "2027-04-27"], // the new bag (3.13)
    ["2027-04-30", usual, "2027-05-03", "2027-05-04"], // two new bags (3.37)
    ["2027-04-16", near, "2027-04-17", "2027-04-19"], // a bag that is ready now (1.22)
    ["2027-04-21", near, "2027-04-22", "2027-04-23"], // pickup becomes a parcel (3.18)
    ["2027-04-22", near, "2027-04-23", "2027-04-24"], // shipped instead (3.21, 3.39)
  ])("leaves on %s: what the pages say", (leaves, days, from, until) => {
    expect(arrival(day(leaves), days)).toEqual({ from, until });
  });

  it("no mail on Sundays and holidays", () => {
    const memorialDay = [day("2027-05-31")];
    expect(arrival(day("2027-05-28"), usual, memorialDay)).toEqual({
      from: "2027-06-01",
      until: "2027-06-02",
    });
    expect(arrival(day("2027-05-29"), { min: 1, max: 1 }, memorialDay).from).toBe("2027-06-01");
  });

  it("three days late counts from the last day we had promised", () => {
    expect(mayChooseFrom(arrival(day("2027-04-16"), usual), 3)).toBe("2027-04-23");
  });

  describe("when it should have left", () => {
    const zone = "America/Chicago";
    const leavesOn = day("2027-04-21");
    const at = (on: string, hour: number) => atLocal(day(on), hour * 60, zone);
    const arrives = arrival(leavesOn, usual);
    const box = { status: "roasted", leavesOn, arrives, roastedOn: leavesOn };

    it("says no day anymore, and in the night after that day it still does: the mail may have it", () => {
      expect(stillArrives(box, zone, at("2027-04-21", 23))).toBe(arrives);
      expect(stillArrives(box, zone, at("2027-04-22", 9))).toBe(arrives);
      expect(stillArrives(box, zone, at("2027-04-22", 10))).toBeNull();
      // Roasted on the day after: nobody has to wait for the morning to know it.
      expect(stillArrives({ ...box, roastedOn: day("2027-04-22") }, zone, at("2027-04-22", 8))).toBeNull();
    });

    it("counts a box that is on its way from what was promised", () => {
      expect(stillArrives({ ...box, status: "shipped" }, zone, at("2027-04-26", 12))).toBe(arrives);
      expect(stillArrives({ ...box, leavesOn: null }, zone, at("2027-04-26", 12))).toBe(arrives);
    });

    it("knows whether the shop or the mail was late", () => {
      expect(leftLate(leavesOn, at("2027-04-21", 20), zone)).toBe(false);
      expect(leftLate(leavesOn, at("2027-04-22", 2), zone)).toBe(false);
      expect(leftLate(leavesOn, at("2027-04-22", 17), zone)).toBe(true);
      expect(leftLate(null, at("2027-04-22", 17), zone)).toBe(false);
      expect(leftLate(leavesOn, null, zone)).toBe(false);
    });
  });

  it("refuses days that make no sense", () => {
    expect(() => arrival(day("2027-04-16"), { min: 0, max: 2 })).toThrow(RangeError);
    expect(() => arrival(day("2027-04-16"), { min: 3, max: 2 })).toThrow(RangeError);
    expect(() => arrival(day("2027-04-16"), { min: 1.5, max: 2 })).toThrow(RangeError);
  });
});

describe("the day on a label", () => {
  const memorial = [day("2027-05-31")];
  it.each([
    ["before the mail comes", "2027-04-21", 13 * 60, 13 * 60 + 30, "2027-04-21"],
    ["after it was there", "2027-04-21", 13 * 60 + 30, 13 * 60 + 30, "2027-04-22"],
    ["nobody has said when it comes, in the afternoon", "2027-04-21", 16 * 60, null, "2027-04-21"],
    ["nobody has said when it comes, in the evening", "2027-04-21", 20 * 60, null, "2027-04-22"],
    ["on a Saturday evening", "2027-04-24", 20 * 60, null, "2027-04-26"],
    ["on a Sunday morning", "2027-04-25", 9 * 60, null, "2027-04-26"],
    ["on the Saturday before a holiday", "2027-05-29", 20 * 60, null, "2027-06-01"],
  ])("%s", (_, on, minutes, comesAt, expected) => {
    expect(mailTakesIt({ day: day(on), minutes }, comesAt, memorial)).toBe(expected);
  });
});
