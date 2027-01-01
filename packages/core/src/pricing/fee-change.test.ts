import { describe, expect, it } from "vitest";
import { NOTICE_DAYS } from "../shared/limits";
import { plainDate } from "../shared/plain-date";
import { firstDayOf, isDearer } from "./fee-change";
import type { FeePlan } from "./types";

const plan = (code: string, first: number, repeat: number, own = 0): FeePlan => ({
  id: code,
  code,
  family: code,
  startsAt: null,
  rules: [
    { id: `${code}-1`, acquisition: "platform", orderSeq: "first", rateBps: first },
    { id: `${code}-2`, acquisition: "platform", orderSeq: "repeat", rateBps: repeat },
    { id: `${code}-3`, acquisition: "roastery", orderSeq: "any", rateBps: own },
  ],
});
const standard = plan("standard", 2500, 1000);
const partner = plan("partner", 2000, 1000);
const today = plainDate("2027-04-15");

describe("when we change what a shop pays", () => {
  it("a lower fee can start today", () => {
    expect(firstDayOf(partner, standard, today)).toBe(today);
    expect(firstDayOf(standard, standard, today)).toBe(today);
  });

  it("a higher fee needs 30 days after our letter", () => {
    expect(NOTICE_DAYS).toBe(30);
    expect(firstDayOf(standard, partner, today)).toBe("2027-05-15");
  });

  it("one rate that goes up is enough, also when the others go down", () => {
    expect(isDearer(standard, plan("swap", 1000, 1100))).toBe(true);
    expect(isDearer(standard, plan("own", 1000, 1000, 100))).toBe(true);
    expect(isDearer(standard, plan("less", 2400, 900))).toBe(false);
  });
});
