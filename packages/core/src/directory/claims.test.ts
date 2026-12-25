import { describe, expect, it } from "vitest";
import { type ClaimNow, type ClaimRules, nextClaimStep, waitsForUs } from "./claims";

const rules: ClaimRules = { codeMinutes: 15, maxTries: 5, ownerAnswerDays: 3, protectedDays: 7 };
const claim = (over: Partial<ClaimNow> = {}): ClaimNow => ({
  proof: "email_code",
  proofHolds: null,
  hasOwner: false,
  says: "owner",
  ownerAnswer: null,
  daysSinceAsked: 0,
  ...over,
});
const next = (over: Partial<ClaimNow>) => nextClaimStep(claim(over), rules);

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
  it("meeting us at the shop is proof", () => {
    expect(next({ proof: "in_person", proofHolds: true })).toBe("yours");
  });
});

describe("when the page already has an owner", () => {
  it("somebody who works there is let in by the owner, or not at all", () => {
    const worker = { hasOwner: true, says: "works_there" as const };
    expect(next(worker)).toBe("ask_owner");
    expect(next({ ...worker, daysSinceAsked: 2 })).toBe("wait_for_owner");
    expect(next({ ...worker, ownerAnswer: "yes" })).toBe("on_the_team");
    expect(next({ ...worker, ownerAnswer: "no" })).toBe("refused");
    expect(next({ ...worker, daysSinceAsked: 3 })).toBe("refused");
  });
  it("a new owner: the old one hears first, silence for three days moves on to the license", () => {
    const buyer = { hasOwner: true, proof: "license" as const, proofHolds: true };
    expect(next(buyer)).toBe("ask_owner");
    expect(next({ ...buyer, daysSinceAsked: 1 })).toBe("wait_for_owner");
    expect(next({ ...buyer, ownerAnswer: "yes" })).toBe("yours");
    expect(next({ ...buyer, daysSinceAsked: 3 })).toBe("yours");
  });
  it("a code alone never takes a page away from somebody who says no", () => {
    expect(next({ hasOwner: true, proofHolds: true, ownerAnswer: "no" })).toBe("person_checks");
    expect(next({ hasOwner: true, proofHolds: true, daysSinceAsked: 5 })).toBe("person_checks");
  });
});

describe("the first week", () => {
  it("hours change at once, the name and the address wait for our look", () => {
    expect(waitsForUs("hours", 0, rules)).toBe(false);
    expect(waitsForUs("address", 0, rules)).toBe(true);
    expect(waitsForUs("address", 7, rules)).toBe(false);
  });
});
