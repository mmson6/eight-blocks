import { describe, expect, it } from "vitest";
import { decideProblem, HANDLING, type ProblemKind, type ProblemNow, type ProblemRules } from "./handling";

const rules: ProblemRules = {
  reportDays: 14,
  autoUpToCents: 2500,
  personFromReports: 3,
  batchFromReports: 2,
};
const report = (kind: ProblemKind, over: Partial<ProblemNow> = {}): ProblemNow => ({
  kind,
  amountCents: 2200,
  daysSince: 1,
  hasPhoto: true,
  customerReports: 1,
  batchReports: 1,
  tasteRefundUsed: false,
  ...over,
});
const decide = (kind: ProblemKind, over: Partial<ProblemNow> = {}) =>
  decideProblem(report(kind, over), rules);

describe("the table", () => {
  it("every problem has something to offer and somebody who pays", () => {
    for (const [kind, h] of Object.entries(HANDLING)) {
      expect(h.remedies.length, kind).toBeGreaterThan(0);
      expect(h.pays, kind).toBeTruthy();
    }
  });
  it("whoever did nothing wrong can have the money back", () => {
    const without = Object.entries(HANDLING).filter(([, h]) => !h.remedies.includes("refund"));
    // The customer typed a wrong address, or the money is on its way already.
    expect(without.map(([kind]) => kind)).toEqual(["came_back_address", "refund_missing"]);
  });
  it("the roastery pays for its own mistakes, never for the carrier or for taste", () => {
    for (const h of Object.values(HANDLING)) {
      if (h.group === "delivery" || h.group === "taste") expect(h.pays).not.toBe("roastery");
      if (h.group === "bag" || h.group === "pickup") expect(h.pays).toBe("roastery");
    }
  });
  it("a box that the shop gave away late, and with which the mail is in time, is on the shop", () => {
    expect(decide("late", { shopsDelay: true }).pays).toBe("roastery");
    expect(decide("late", { shopsDelay: false }).pays).toBe("platform");
    expect(decide("not_here", { shopsDelay: true }).pays).toBe("platform");
  });
  it("only taste is hidden from the roastery behind a total", () => {
    const hidden = Object.entries(HANDLING).filter(([, h]) => h.roasterySees === "total");
    expect(hidden.map(([kind]) => kind)).toEqual(["not_my_taste"]);
  });
  it("a customer's card is between them and us", () => {
    for (const h of Object.values(HANDLING)) {
      expect(h.roasterySees === "nothing").toBe(h.group === "payment");
    }
  });
});

describe("what happens after Send", () => {
  it("a wrong grind with a photo is solved at once", () => {
    expect(decide("wrong_grind")).toEqual({
      next: "solve",
      pays: "roastery",
      checkBatch: false,
      stopBatch: false,
    });
  });
  it("without the photo we ask for it first", () => {
    expect(decide("wrong_grind", { hasPhoto: false }).next).toBe("photo");
    expect(decide("missing_bag", { hasPhoto: false }).next).toBe("solve");
  });
  it("large amounts and the third report wait for a person", () => {
    expect(decide("missing_bag", { amountCents: 5200 }).next).toBe("person");
    expect(decide("missing_bag", { customerReports: 3 }).next).toBe("person");
  });
  it("the new bag was wrong too: a person looks, but safety does not wait for one", () => {
    expect(decide("wrong_grind", { secondTime: true }).next).toBe("person");
    expect(decide("foreign_object", { secondTime: true }).next).toBe("call");
  });
  it("after 14 days it is too late, except for safety", () => {
    expect(decide("old_date", { daysSince: 15 }).next).toBe("too_late");
    expect(decide("foreign_object", { daysSince: 60 }).next).toBe("call");
  });
  it("a city can give more days, and the rule keeps what its pages say", () => {
    const now = report("old_date", { daysSince: 21 });
    expect(decideProblem(now, { ...rules, reportDays: 21 }).next).toBe("solve");
    expect(decideProblem(now, { ...rules, reportDays: 20 }).next).toBe("too_late");
  });
  it("taste: a tip first, one bag once", () => {
    expect(decide("not_my_taste").next).toBe("try");
    expect(decide("not_my_taste", { tasteRefundUsed: true }).next).toBe("no");
  });
  it("one smoky bag is on us, two from the same roast are the roast", () => {
    expect(decide("burnt_or_stale")).toMatchObject({ pays: "platform", checkBatch: false });
    expect(decide("burnt_or_stale", { batchReports: 2 })).toMatchObject({
      pays: "roastery",
      checkBatch: true,
      stopBatch: false,
    });
  });
  it("something in the bag stops the batch and rings a person, photo or not, whatever it costs", () => {
    expect(decide("foreign_object", { hasPhoto: false, amountCents: 9000, customerReports: 5 })).toEqual({
      next: "call",
      pays: "roastery",
      checkBatch: true,
      stopBatch: true,
    });
    expect(decide("felt_ill", { hasPhoto: false }).stopBatch).toBe(true);
  });
});
