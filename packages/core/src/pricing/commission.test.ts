import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { InMemoryFeePlans, seedLaunchFeePlans } from "../testing";
import { commissionCents, commissionFor, feesFrom, newestOf, versionOn } from "./commission";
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

  it("knows what changes next, and that a higher fee never comes for whoever has given notice", async () => {
    const plans = seedLaunchFeePlans();
    plans.assign(ROASTERY, "partner", "2026-05-01T00:00:00Z", "2027-03-01T06:00:00Z");
    const says = async (when: Date) => {
      const { now, next } = feesFrom(await dataFor(plans), when);
      return [now.code, next?.plan.code ?? null, next?.from.toISOString() ?? null];
    };
    expect(await says(at)).toEqual(["partner", "standard", "2027-03-01T06:00:00.000Z"]);
    expect(await says(new Date("2027-04-01T12:00:00Z"))).toEqual(["standard", null, null]);
    plans.notices.set(ROASTERY, new Date("2026-11-20T12:00:00Z"));
    expect(await says(at)).toEqual(["partner", null, null]);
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
    // The rate for a first order says nothing about the ones after it.
    expect(() => commissionFor(data, { acquisition: "platform", orderSeq: "repeat", at })).toThrow(
      'Fee plan "standard" has no rule for platform/repeat',
    );
  });

  it("fails loudly when a shop has a plan that does not exist", async () => {
    const data = await dataFor(seedLaunchFeePlans());
    const lost = { feePlanId: "gone", startsAt: new Date("2026-01-01T00:00:00Z"), endsAt: null };
    expect(() =>
      commissionFor(
        { ...data, assignments: [lost] as unknown as typeof data.assignments },
        { acquisition: "platform", orderSeq: "first", at },
      ),
    ).toThrow("Assignment points at unknown fee plan gone");
    expect(new PricingConfigError("x").name).toBe("PricingConfigError");
  });

  it("a notice given later changes nothing about an order from before it", async () => {
    const plans = seedLaunchFeePlans();
    plans.assign(ROASTERY, "partner", "2026-12-01T00:00:00Z");
    plans.notices.set(ROASTERY, new Date("2026-12-05T12:00:00Z"));
    const quote = commissionFor(await dataFor(plans), {
      acquisition: "platform",
      orderSeq: "first",
      at: new Date("2026-11-05T12:00:00Z"),
    });
    expect(quote.planCode).toBe("standard");
  });

  it("finds the version of a day in whatever order the plans come", () => {
    const version = (code: string, startsAt: string | null) =>
      ({
        id: code,
        code,
        family: "standard",
        startsAt: startsAt ? new Date(startsAt) : null,
        rules: [],
      }) as never;
    const plans = [
      version("standard-3", "2027-09-01T05:00:00Z"),
      version("standard", null),
      version("standard-2", "2027-06-01T05:00:00Z"),
    ];
    const on = (day: string) => versionOn(plans, "standard", new Date(`${day}T12:00:00Z`)).code;
    expect([on("2027-05-31"), on("2027-06-01"), on("2027-08-31"), on("2027-12-24")]).toEqual([
      "standard",
      "standard-2",
      "standard-2",
      "standard-3",
    ]);
    expect(newestOf(plans, "standard").code).toBe("standard-3");
    expect(() => newestOf(plans, "partner")).toThrow('Fee plan "partner" is missing');
  });

  it("fails loudly when the default plan is missing", () => {
    expect(() =>
      commissionFor(
        { plans: [], assignments: [], noticeGivenAt: null },
        { acquisition: "platform", orderSeq: "first", at },
      ),
    ).toThrow(/Fee plan "standard" is missing/);
  });
});

describe("a plan whose rates change", () => {
  const plans = seedLaunchFeePlans();
  plans.addPlan(
    "standard-2",
    [
      ["platform", "first", 2700],
      ["platform", "repeat", 1000],
      ["roastery", "any", 0],
    ],
    { family: "standard", startsAt: "2027-06-01T05:00:00Z" },
  );
  plans.assign("on_standard", "standard", "2027-04-19T13:00:00Z");
  plans.assign("partner_until_july", "partner", "2027-01-04T14:00:00Z", "2027-07-04T05:00:00Z");
  const rate = async (shop: string, at: string) =>
    commissionFor(await plans.loadPricingData(shop), {
      acquisition: "platform",
      orderSeq: "first",
      at: new Date(at),
    });

  it("counts from its first day on, for whoever has it and for whoever has none", async () => {
    for (const shop of ["on_standard", "without_a_plan"]) {
      expect((await rate(shop, "2027-06-01T04:59:59Z")).rateBps).toBe(2500);
      expect(await rate(shop, "2027-06-01T05:00:00Z")).toMatchObject({
        rateBps: 2700,
        planCode: "standard-2",
      });
    }
  });

  it("reaches a partner only when its own time is over", async () => {
    expect((await rate("partner_until_july", "2027-06-15T12:00:00Z")).rateBps).toBe(2000);
    expect((await rate("partner_until_july", "2027-07-05T12:00:00Z")).rateBps).toBe(2700);
  });

  it("does not reach a shop that said before that it leaves", async () => {
    plans.assign("leaves", "standard", "2027-04-19T13:00:00Z");
    plans.notices.set("leaves", new Date("2027-05-20T12:00:00Z"));
    expect((await rate("leaves", "2027-06-10T12:00:00Z")).rateBps).toBe(2500);
  });

  it("is what somebody signs today, also when it begins later", async () => {
    const { plans: all } = await plans.loadPricingData("x");
    expect(versionOn(all, "standard", new Date("2027-05-01T12:00:00Z")).code).toBe("standard");
    expect(newestOf(all, "standard").code).toBe("standard-2");
    expect(() => newestOf(all, "nothing")).toThrow(/is missing/);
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
