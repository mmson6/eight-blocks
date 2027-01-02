import { describe, expect, it } from "vitest";
import { type ClaimNow, nextClaimStep, visitTimes } from "./claims";

const claim = (over: Partial<ClaimNow> = {}): ClaimNow => ({
  proof: "email_code",
  proofHolds: null,
  hasOwner: false,
  says: "owner",
  ownerAnswer: null,
  daysSinceAsked: 0,
  ...over,
});
const next = (over: Partial<ClaimNow>) => nextClaimStep(claim(over), 3);

describe("claiming a page", () => {
  it("a code settles it on the spot", () => {
    expect(next({})).toBe("wait_for_proof");
    expect(next({ proofHolds: true })).toBe("yours");
    expect(next({ proofHolds: false })).toBe("refused");
  });
  it("a license or a message from Instagram waits for a person", () => {
    expect(next({ proof: "license" })).toBe("person_checks");
    expect(next({ proof: "instagram" })).toBe("person_checks");
    expect(next({ proof: "license", proofHolds: true })).toBe("yours");
  });
});

describe("when the page already has an owner", () => {
  it("somebody who works there is let in by the owner, or not at all", () => {
    const worker = { hasOwner: true, says: "works_there" as const };
    expect(next(worker)).toBe("ask_owner");
    expect(next({ ...worker, daysSinceAsked: 2 })).toBe("wait_for_owner");
    expect(next({ ...worker, ownerAnswer: "staff" })).toBe("on_the_team");
    expect(next({ ...worker, ownerAnswer: "owner" })).toBe("on_the_team");
    expect(next({ ...worker, ownerAnswer: "no" })).toBe("refused");
    expect(next({ ...worker, daysSinceAsked: 3 })).toBe("refused");
  });
  it("a new owner: the old one hears first, silence for three days moves on to the license", () => {
    const buyer = { hasOwner: true, proof: "license" as const, proofHolds: true };
    expect(next(buyer)).toBe("ask_owner");
    expect(next({ ...buyer, daysSinceAsked: 1 })).toBe("wait_for_owner");
    expect(next({ ...buyer, ownerAnswer: "owner" })).toBe("yours");
    // Only the license is stronger than "as staff", also while a person still compares it.
    const staff = { ...buyer, ownerAnswer: "staff" as const };
    expect(next(staff)).toBe("yours");
    expect(next({ ...staff, proofHolds: null })).toBe("person_checks");
    expect(next({ ...staff, proofHolds: false })).toBe("on_the_team");
    expect(next({ ...staff, proof: "email_code" })).toBe("on_the_team");
    expect(next({ ...buyer, daysSinceAsked: 3 })).toBe("yours");
  });
  it("a code alone never takes a page away from somebody who says no", () => {
    expect(next({ hasOwner: true, proofHolds: true, ownerAnswer: "no" })).toBe("person_checks");
    expect(next({ hasOwner: true, proofHolds: true, daysSinceAsked: 5 })).toBe("person_checks");
  });
});

describe("we come by", () => {
  it("on five working days, from the day after tomorrow on", () => {
    // Thursday, April 15, 2027, 9:12 in the morning in Chicago.
    const times = visitTimes(new Date("2027-04-15T14:12:00Z"), "America/Chicago").map((t) => t.toISOString());
    expect(times).toHaveLength(10);
    expect(times.slice(0, 3)).toEqual([
      "2027-04-19T15:00:00.000Z",
      "2027-04-19T19:00:00.000Z",
      "2027-04-20T15:00:00.000Z",
    ]);
    expect(times.at(-1)).toBe("2027-04-23T19:00:00.000Z");
  });
});
