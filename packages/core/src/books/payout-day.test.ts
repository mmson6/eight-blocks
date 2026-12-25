import { describe, expect, it } from "vitest";
import type { FilesEvery } from "../shared/period";
import { plainDate, weekday } from "../shared/plain-date";
import { lastPayoutDay, lastTaxPeriod, leavesNow, payoutDay, taxPayoutDay, weekPaidIn } from "./payout-day";

const d = plainDate;

describe("the Friday on which a shop is paid", () => {
  it.each([
    ["2027-04-26", "2027-05-07"], // Monday
    ["2027-04-28", "2027-05-07"], // Wednesday
    ["2027-05-02", "2027-05-07"], // Sunday
    ["2027-05-03", "2027-05-14"], // the next Monday
  ])("%s is paid on %s", (released, paid) => {
    expect(payoutDay(d(released))).toBe(paid);
  });

  it("pays the week from Monday to Sunday before, whatever day it is", () => {
    const week = { from: "2027-04-05", until: "2027-04-11", arrives: "2027-04-16" };
    for (const today of ["2027-04-12", "2027-04-15", "2027-04-18"])
      expect(weekPaidIn(d(today))).toEqual(week);
    expect(weekPaidIn(d("2027-04-19")).from).toBe("2027-04-12");
  });

  it("sends the money on Wednesday at six, so that it is there on Friday", () => {
    const friday = d("2027-04-16");
    expect(leavesNow(friday, { day: d("2027-04-13"), minutes: 1200 })).toBe(false);
    expect(leavesNow(friday, { day: d("2027-04-14"), minutes: 359 })).toBe(false);
    expect(leavesNow(friday, { day: d("2027-04-14"), minutes: 360 })).toBe(true);
    expect(leavesNow(friday, { day: d("2027-04-15"), minutes: 0 })).toBe(true);
  });

  it("waits two weeks longer with the last money of a shop that leaves", () => {
    // Web 9.6: the last orders go out on Thursday, May 20.
    expect(lastPayoutDay(d("2027-05-20"), 14)).toBe("2027-06-11");
  });
});

describe("the sales tax that we set aside", () => {
  it("comes on the second Friday after the period, so before the 20th", () => {
    // Web 9.1: January to March, sent on Friday, April 9.
    expect(taxPayoutDay(d("2027-03-31"))).toBe("2027-04-09");
    for (let month = 1; month <= 12; month++) {
      const end = d(new Date(Date.UTC(2027, month, 0)).toISOString().slice(0, 10));
      const paid = taxPayoutDay(end);
      expect(weekday(paid)).toBe(5);
      expect(Number(paid.slice(8))).toBeGreaterThan(7);
      expect(Number(paid.slice(8))).toBeLessThan(15);
    }
  });

  it.each<[FilesEvery, string, string, string]>([
    ["month", "2027-04-15", "2027-03-01", "2027-03-31"],
    ["month", "2027-01-05", "2026-12-01", "2026-12-31"],
    ["quarter", "2027-04-15", "2027-01-01", "2027-03-31"],
    ["quarter", "2027-06-30", "2027-01-01", "2027-03-31"],
    ["quarter", "2027-02-01", "2026-10-01", "2026-12-31"],
    ["year", "2027-04-15", "2026-01-01", "2026-12-31"],
  ])("a shop that files every %s looks back from %s to %s until %s", (every, today, from, until) => {
    expect(lastTaxPeriod(every, d(today))).toMatchObject({ from, until });
  });
});
