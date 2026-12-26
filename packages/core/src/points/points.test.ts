import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Cents, cents } from "../shared/money";
import { holds } from "../testing";
import {
  POINTS_FOR_A_DOLLAR,
  type PointsPolicy,
  payWithPoints,
  pointsEarned,
  pointsEndOn,
  pointsOfPart,
  takesPointsAway,
  worthOf,
} from "./points";

const policy: PointsPolicy = {
  perDollar: 1,
  forADollar: 50,
  months: 12,
  alsoWithoutFee: false,
  alsoWithDiscount: true,
  forAFriend: 150,
};
const c = cents;
const order = (paid: number, more: { commissionBps?: number; hadDiscount?: boolean } = {}) => ({
  paid: c(paid),
  commissionBps: 2500,
  hadDiscount: false,
  ...more,
});
const sum = (list: readonly number[]) => list.reduce((n, x) => n + x, 0);

describe("what points are worth", () => {
  it("fifty are a dollar, and one is always whole cents", () => {
    expect([worthOf(184, policy), worthOf(50, policy), worthOf(1, policy), worthOf(0, policy)]).toEqual([
      368, 100, 2, 0,
    ]);
    for (const forADollar of POINTS_FOR_A_DOLLAR) {
      expect(worthOf(7, { forADollar })).toBe(7 * worthOf(1, { forADollar }));
    }
  });
});

describe("paying with points", () => {
  it("takes all of them off, shared by what each order costs", () => {
    // Dana's bag: $19.00 at Blue Door after the $3.00, and $42.00 at Cedar & Sons.
    const parts = payWithPoints(184, [c(1900), c(4200)], policy);
    expect(sum(parts.map((p) => p.points))).toBe(184);
    expect(sum(parts.map((p) => p.cents))).toBe(368);
    expect(parts).toEqual([
      { points: 57, cents: 114 },
      { points: 127, cents: 254 },
    ]);
  });
  it("leaves fifty cents, because a card cannot pay less", () => {
    expect(payWithPoints(5000, [c(1900)], policy)).toEqual([{ points: 925, cents: 1850 }]);
    expect(payWithPoints(5000, [c(1901)], policy)).toEqual([{ points: 925, cents: 1850 }]);
    expect(payWithPoints(5000, [c(50)], policy)).toEqual([{ points: 0, cents: 0 }]);
    expect(payWithPoints(5000, [c(30), c(0)], policy)).toEqual([
      { points: 0, cents: 0 },
      { points: 0, cents: 0 },
    ]);
  });
  it("is nothing without points, and with a balance below zero", () => {
    for (const balance of [0, -20]) {
      expect(payWithPoints(balance, [c(1900), c(4200)], policy)).toEqual([
        { points: 0, cents: 0 },
        { points: 0, cents: 0 },
      ]);
    }
    expect(payWithPoints(100, [], policy)).toEqual([]);
    expect(payWithPoints(100, [c(0)], policy)).toEqual([{ points: 0, cents: 0 }]);
  });
  it("never pays more than an order costs, for any bag", async () => {
    const coffee = fc.integer({ min: 1, max: 12_000 });
    await holds(
      [
        fc.integer({ min: 0, max: 20_000 }),
        fc.array(coffee, { minLength: 1, maxLength: 7 }),
        fc.constantFrom(...POINTS_FOR_A_DOLLAR),
      ],
      (balance, coffees, forADollar) => {
        const parts = payWithPoints(balance, coffees as Cents[], { forADollar });
        const points = sum(parts.map((p) => p.points));
        const off = sum(parts.map((p) => p.cents));
        expect(points).toBeLessThanOrEqual(balance);
        expect(off).toBe(worthOf(points, { forADollar }));
        expect(points === 0 || sum(coffees) - off >= 50).toBe(true);
        for (const [i, p] of parts.entries()) {
          expect(p.cents).toBeLessThanOrEqual(coffees[i] ?? 0);
          expect(p.points === 0).toBe(p.cents === 0);
        }
      },
    );
  });
});

describe("points for an order", () => {
  it("one for each dollar of coffee after the discount, counted over the whole payment", () => {
    // $64.00 of coffee less $3.00 are 61 points (docs/PRODUCT.md).
    expect(pointsEarned([order(1900, { hadDiscount: true }), order(4200)], policy)).toEqual([19, 42]);
    expect(pointsEarned([order(1940), order(4190)], policy)).toEqual([19, 42]);
    // With 184 points used it is $57.32.
    expect(sum(pointsEarned([order(1786), order(3946)], policy))).toBe(57);
    expect(pointsEarned([order(99)], policy)).toEqual([0]);
  });
  it("none where we earn nothing, and the dollars of such an order count for nobody else", () => {
    const own = order(2250, { commissionBps: 0 });
    expect(pointsEarned([own, order(1950)], policy)).toEqual([0, 19]);
    expect(pointsEarned([own], { ...policy, alsoWithoutFee: true })).toEqual([22]);
  });
  it("none on an order with a discount, if we decide so", () => {
    const strict = { ...policy, alsoWithDiscount: false };
    expect(pointsEarned([order(1900, { hadDiscount: true }), order(4200)], strict)).toEqual([0, 42]);
  });
  it("two for each dollar are two for each whole dollar", () => {
    expect(pointsEarned([order(1999)], { ...policy, perDollar: 2 })).toEqual([38]);
  });
});

describe("the points of a refund", () => {
  it("are those of its bags", () => {
    const part = { coffee: c(2100), before: c(0), all: c(4200) };
    expect(pointsOfPart(42, part)).toBe(21);
    expect(pointsOfPart(41, part) + pointsOfPart(41, { ...part, before: c(2100) })).toBe(41);
    expect(pointsOfPart(42, { ...part, coffee: c(4200) })).toBe(42);
    expect(pointsOfPart(0, part)).toBe(0);
    expect(pointsOfPart(5, { coffee: c(0), before: c(0), all: c(0) })).toBe(0);
  });
  it("add up to the points of the order, however it goes back", async () => {
    await holds(
      [
        fc.integer({ min: 0, max: 500 }),
        fc.array(fc.integer({ min: 1, max: 5000 }), { minLength: 1, maxLength: 8 }),
      ],
      (points, bags) => {
        const all = c(sum(bags));
        let before = 0;
        let back = 0;
        for (const bag of bags) {
          const part = pointsOfPart(points, { coffee: c(bag), before: c(before), all });
          expect(part).toBeGreaterThanOrEqual(0);
          back += part;
          before += bag;
        }
        expect(back).toBe(points);
      },
    );
  });
});

describe("the end of points", () => {
  const end = (last: string, months = 12) => pointsEndOn(new Date(last), { months }).toISOString();
  it("comes a year after the last order, also for a day that the month does not have", () => {
    expect(end("2026-05-15T14:12:00Z")).toBe("2027-05-15T14:12:00.000Z");
    expect(end("2028-02-29T14:12:00Z")).toBe("2029-02-28T14:12:00.000Z");
    expect(end("2026-08-31T14:12:00Z", 6)).toBe("2027-02-28T14:12:00.000Z");
  });
  it("knows which change is worse for somebody who has some", () => {
    expect(takesPointsAway(policy, { ...policy, forADollar: 100 })).toBe(true);
    expect(takesPointsAway(policy, { ...policy, months: 6 })).toBe(true);
    expect(takesPointsAway(policy, { ...policy, forADollar: 25, months: 24 })).toBe(false);
    // What the next orders bring takes nothing away from anybody.
    expect(takesPointsAway(policy, { ...policy, perDollar: 0 })).toBe(false);
  });
});
