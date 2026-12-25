import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { InMemoryFeePlans, seedLaunchFeePlans } from "../testing";
import { commissionCents, commissionFor } from "./commission";
import { type Acquisition, type OrderSeq, PricingConfigError } from "./types";

const ROASTERY = "roastery-1";
const at = new Date("2026-12-01T12:00:00Z");

async function dataFor(plans: InMemoryFeePlans) {
  return plans.loadPricingData(ROASTERY);
}

describe("commissionFor", () => {
  // Every cell of the fee table in docs/PRODUCT.md, using the launch seed rows.
  const table: Array<[plan: string, Acquisition, OrderSeq, expectedBps: number]> = [
    ["standard", "platform", "first", 2500],
    ["standard", "platform", "repeat", 1000],
    ["standard", "roastery", "first", 0],
    ["standard", "roastery", "repeat", 0],
    ["partner", "platform", "first", 2000],
    ["partner", "platform", "repeat", 1000],
    ["partner", "roastery", "first", 0],
    ["partner", "roastery", "repeat", 0],
    ["friend_trial", "platform", "first", 0],
    ["friend_trial", "platform", "repeat", 0],
    ["friend_trial", "roastery", "first", 0],
    ["friend_trial", "roastery", "repeat", 0],
  ];

  it.each(table)("%s plan, %s-acquired, %s order → %i bps", async (plan, acquisition, orderSeq, bps) => {
    const plans = seedLaunchFeePlans();
    plans.assign(ROASTERY, plan, "2026-01-01T00:00:00Z");

    const quote = commissionFor(await dataFor(plans), { acquisition, orderSeq, at });

    expect(quote.planCode).toBe(plan);
    expect(quote.rateBps).toBe(bps);
  });

  it("uses the standard plan when the roastery has no assignment", async () => {
    const quote = commissionFor(await dataFor(seedLaunchFeePlans()), {
      acquisition: "platform",
      orderSeq: "first",
      at,
    });
    expect(quote.planCode).toBe("standard");
  });

  it("keeps the rate of the day on which a shop gave notice, unless the new one is lower", async () => {
    const input = { acquisition: "platform", orderSeq: "first" } as const;
    const plans = seedLaunchFeePlans();
    plans.assign(ROASTERY, "partner", "2026-05-01T00:00:00Z", "2026-11-01T00:00:00Z");
    plans.assign(ROASTERY, "friend_trial", "2026-12-10T00:00:00Z");
    const rateOn = async (day: string) =>
      commissionFor(await dataFor(plans), { ...input, at: new Date(`${day}T12:00:00Z`) }).planCode;
    expect(await rateOn("2026-11-05")).toBe("standard");
    plans.notices.set(ROASTERY, new Date("2026-10-20T12:00:00Z"));
    expect(await rateOn("2026-10-19")).toBe("partner");
    expect(await rateOn("2026-11-05")).toBe("partner");
    expect(await rateOn("2026-12-11")).toBe("friend_trial");
    // Too late: the higher rate counted already.
    plans.notices.set(ROASTERY, new Date("2026-11-03T12:00:00Z"));
    expect(await rateOn("2026-11-05")).toBe("standard");
  });

  it("moves from the partner plan back to standard when the assignment ends", async () => {
    const plans = seedLaunchFeePlans();
    plans.assign(ROASTERY, "partner", "2026-11-01T00:00:00Z", "2027-05-01T00:00:00Z");
    const data = await dataFor(plans);
    const input = { acquisition: "platform", orderSeq: "first" } as const;

    expect(commissionFor(data, { ...input, at: new Date("2026-10-31T23:59:59Z") }).planCode).toBe("standard");
    expect(commissionFor(data, { ...input, at: new Date("2026-11-01T00:00:00Z") }).planCode).toBe("partner");
    expect(commissionFor(data, { ...input, at: new Date("2027-04-30T23:59:59Z") }).planCode).toBe("partner");
    // The end is exclusive: at the end instant the old plan no longer applies.
    expect(commissionFor(data, { ...input, at: new Date("2027-05-01T00:00:00Z") }).planCode).toBe("standard");
  });

  it("lets the assignment that started last win when two overlap", async () => {
    const plans = seedLaunchFeePlans();
    plans.assign(ROASTERY, "partner", "2026-01-01T00:00:00Z");
    plans.assign(ROASTERY, "friend_trial", "2026-11-01T00:00:00Z");

    const quote = commissionFor(await dataFor(plans), { acquisition: "platform", orderSeq: "first", at });
    expect(quote.planCode).toBe("friend_trial");
  });

  it("prefers a rule for the exact order sequence over an 'any' rule", async () => {
    const plans = new InMemoryFeePlans();
    plans.addPlan("standard", [
      ["platform", "any", 1200],
      ["platform", "first", 3000],
    ]);
    const data = await dataFor(plans);

    expect(commissionFor(data, { acquisition: "platform", orderSeq: "first", at }).rateBps).toBe(3000);
    expect(commissionFor(data, { acquisition: "platform", orderSeq: "repeat", at }).rateBps).toBe(1200);
  });

  it("fails loudly when the plan has no matching rule instead of guessing a rate", async () => {
    const plans = new InMemoryFeePlans();
    plans.addPlan("standard", [["platform", "first", 2500]]);

    const data = await dataFor(plans);

    expect(() => commissionFor(data, { acquisition: "roastery", orderSeq: "first", at })).toThrow(
      PricingConfigError,
    );
  });

  it("fails loudly when the default plan is missing", () => {
    expect(() =>
      commissionFor(
        { plans: [], assignments: [], noticeGivenAt: null },
        { acquisition: "platform", orderSeq: "first", at },
      ),
    ).toThrow(/Default fee plan/);
  });
});

describe("commissionCents", () => {
  // The worked example in docs/PRODUCT.md: a $22 bag under the standard plan.
  it.each([
    ["platform", "first", 550],
    ["platform", "repeat", 220],
    ["roastery", "first", 0],
  ] as const)("$22 bag, %s-acquired %s order → %i cents", async (acquisition, orderSeq, expected) => {
    const quote = commissionFor(await dataFor(seedLaunchFeePlans()), { acquisition, orderSeq, at });
    expect(commissionCents(quote, cents(2200))).toBe(expected);
  });
});
