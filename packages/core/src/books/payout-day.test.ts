import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { payoutDay } from "./payout-day";

describe("the Friday on which a shop is paid", () => {
  it.each([
    ["2027-04-26", "2027-05-07"], // Monday
    ["2027-04-28", "2027-05-07"], // Wednesday
    ["2027-05-02", "2027-05-07"], // Sunday
    ["2027-05-03", "2027-05-14"], // the next Monday
  ])("%s is paid on %s", (released, paid) => {
    expect(payoutDay(plainDate(released))).toBe(paid);
  });
});
