import { describe, expect, it } from "vitest";
import { costLine, rateOf } from "./says";

const today = "2027-04-21";
const problem = {
  pays: "roastery",
  costCents: 0,
  labelCents: null,
  commissionBackCents: null,
  state: { is: "solved", given: "new_bag" },
  paidOn: null,
} as Parameters<typeof costLine>[0];

describe("what a problem costs the shop", () => {
  it("says it in money, and where it comes from", () => {
    expect(costLine(problem, today)).toEqual({ title: "It costs you the new bag, nothing else" });
    expect(costLine({ ...problem, labelCents: 612, paidOn: "2027-04-28" }, today)).toEqual({
      title: "It costs you the bag and a $6.12 label",
      sub: "From your payout on Wed, Apr 28.",
    });
    expect(
      costLine(
        { ...problem, state: { is: "solved", given: "refund" }, costCents: 2200, commissionBackCents: 220 },
        today,
      ),
    ).toEqual({ title: "It costs you $22.00", sub: "$2.20 of our share comes back to you." });
  });
  it("says nothing of money to staff, and nothing at all before it is decided", () => {
    expect(costLine({ ...problem, costCents: null }, today)?.sub).toBeUndefined();
    expect(costLine({ ...problem, pays: null }, today)).toBeNull();
    expect(costLine({ ...problem, pays: "platform" }, today)?.title).toBe("It costs you nothing");
  });
});

describe("how often something goes wrong", () => {
  const months = (problems: number, orders: number) =>
    ({ months: [{ problems, orders }] }) as unknown as Parameters<typeof rateOf>[0];
  it("counts as long as there are few orders, and gives a share later", () => {
    expect(rateOf(months(1, 12))).toEqual({ n: "1", of: "problem in 12 orders" });
    expect(rateOf(months(7, 500))).toEqual({ n: "1.4", of: "problems in 100 orders" });
  });
});
