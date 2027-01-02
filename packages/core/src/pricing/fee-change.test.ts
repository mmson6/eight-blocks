import { describe, expect, it } from "vitest";
import { NOTICE_DAYS } from "../shared/limits";
import { plainDate } from "../shared/plain-date";
import { firstDayForPlan, firstDayOf, isDearer } from "./fee-change";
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

  // An early partner has our letter about another plan: from May 29, or a free trial from April 20, until the end of a month.
  it.each([
    ["30% for longer than we said", "dear", "05-29", "06-30", null, true],
    ["30% for less long", "dear", "05-29", "06-30", "06-15", false],
    ["a trial that gets shorter", "trial", "04-20", "05-31", "04-30", true],
    ["a trial that gets longer", "trial", "04-20", "05-31", "06-30", false],
  ] as const)("%s, before its first day", (_, family, from, said, now, needsNotice) => {
    const at = (day: string) => new Date(`2027-${day}T05:00:00Z`);
    const first = at(from);
    const told = {
      plans: [standard, partner, plan("dear", 3000, 1000), plan("trial", 0, 0)],
      assignments: [
        { feePlanId: "partner", startsAt: at("01-01"), endsAt: family === "dear" ? first : at("10-19") },
        { feePlanId: family, startsAt: first, endsAt: at(said) },
      ],
      noticeGivenAt: null,
    };
    expect(firstDayForPlan(told, { family, from: first, until: now && at(now) }, today)).toBe(
      needsNotice ? "2027-05-15" : today,
    );
  });

  it("one rate that goes up is enough, also when the others go down", () => {
    expect(isDearer(standard, plan("swap", 1000, 1100))).toBe(true);
    expect(isDearer(standard, plan("own", 1000, 1000, 100))).toBe(true);
    expect(isDearer(standard, plan("less", 2400, 900))).toBe(false);
  });
});
