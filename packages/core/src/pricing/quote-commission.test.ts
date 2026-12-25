import { describe, expect, it } from "vitest";
import { FakeClock, seedLaunchFeePlans } from "../testing";
import { makeQuoteCommission } from "./quote-commission";

const ROASTERY = "roastery-1";

function setup() {
  const feePlans = seedLaunchFeePlans();
  const clock = new FakeClock("2026-12-01T12:00:00Z");
  return { feePlans, clock, quoteCommission: makeQuoteCommission({ feePlans, clock }) };
}

describe("quoteCommission", () => {
  it("quotes the rate and the cents for a platform-acquired first order", async () => {
    const { quoteCommission } = setup();

    const result = await quoteCommission({
      roasteryId: ROASTERY,
      acquisition: "platform",
      orderSeq: "first",
      itemSubtotalCents: 2200,
    });

    expect(result.quote).toMatchObject({ planCode: "standard", rateBps: 2500 });
    expect(result.commissionCents).toBe(550);
    expect(result.at.toISOString()).toBe("2026-12-01T12:00:00.000Z");
  });

  it("returns the rate alone when no amount is given", async () => {
    const { quoteCommission } = setup();
    const result = await quoteCommission({
      roasteryId: ROASTERY,
      acquisition: "platform",
      orderSeq: "repeat",
    });

    expect(result.quote.rateBps).toBe(1000);
    expect(result.commissionCents).toBeNull();
  });

  it("uses the clock, so a plan that ended yesterday no longer applies today", async () => {
    const { quoteCommission, feePlans, clock } = setup();
    feePlans.assign(ROASTERY, "friend_trial", "2026-11-01T00:00:00Z", "2026-12-15T00:00:00Z");
    const order = { roasteryId: ROASTERY, acquisition: "platform", orderSeq: "first" } as const;

    expect((await quoteCommission(order)).quote.planCode).toBe("friend_trial");

    clock.set("2026-12-15T00:00:01Z");
    expect((await quoteCommission(order)).quote.planCode).toBe("standard");
  });

  it("answers for a past date when one is passed", async () => {
    const { quoteCommission, feePlans } = setup();
    feePlans.assign(ROASTERY, "partner", "2026-06-01T00:00:00Z", "2026-09-01T00:00:00Z");

    const result = await quoteCommission({
      roasteryId: ROASTERY,
      acquisition: "platform",
      orderSeq: "first",
      at: new Date("2026-07-04T00:00:00Z"),
    });
    expect(result.quote).toMatchObject({ planCode: "partner", rateBps: 2000 });
  });

  it("rejects an amount that is not whole cents", async () => {
    const { quoteCommission } = setup();
    await expect(
      quoteCommission({
        roasteryId: ROASTERY,
        acquisition: "platform",
        orderSeq: "first",
        itemSubtotalCents: 21.99,
      }),
    ).rejects.toThrow(RangeError);
  });
});
