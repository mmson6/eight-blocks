import { describe, expect, it } from "vitest";
import { disputeCosts, proofOf } from "./proof";

const nothing = { handedOverBy: null, toldAndSilent: false, delivered: false, openReport: false } as const;

describe("proofOf", () => {
  it("is strong with a code, a pass, or the carrier's word", () => {
    expect(proofOf({ ...nothing, handedOverBy: "code" })).toBe("strong");
    expect(proofOf({ ...nothing, handedOverBy: "qr" })).toBe("strong");
    expect(proofOf({ ...nothing, delivered: true })).toBe("strong");
  });
  it("is fair by name, if the customer was told and said nothing (HB-0902)", () => {
    expect(proofOf({ ...nothing, handedOverBy: "name", toldAndSilent: true })).toBe("fair");
    expect(proofOf({ ...nothing, handedOverBy: "name" })).toBe("weak");
  });
  it("is weak with nothing in hand, or when the customer had asked us first", () => {
    expect(proofOf(nothing)).toBe("weak");
    expect(proofOf({ ...nothing, delivered: true, openReport: true })).toBe("weak");
  });
});

describe("disputeCosts", () => {
  it("gives the three sums of the page (Web 10.5)", () => {
    const costs = disputeCosts(1929);
    expect([costs.accept, costs.win, costs.lose]).toEqual([3429, 1500, 4929]);
    expect(costs.worthItFrom).toBeCloseTo(0.44, 2); // 4 or 5 of 10
  });
});
