import type { PointsPage } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { nextDollar, pointsSay as says, signed } from "./points-words";

type Row = PointsPage["rows"][number];
const row = (more: Partial<Row>): Row => ({
  id: "1",
  what: "earned",
  on: "2027-03-29",
  shops: ["Cedar & Sons Coffee"],
  points: 21,
  ...more,
});

const pointsSay = (r: Row) => says(r, "2027-04-15");

describe("points in words", () => {
  it("names the shop first, and what happened", () => {
    expect(pointsSay(row({}))).toEqual({ title: "Cedar & Sons", sub: "Mar 29" });
    expect(pointsSay(row({ on: "2026-09-20" })).sub).toBe("Sep 20, 2026");
    expect(
      pointsSay(row({ what: "on_the_way", shops: ["Blue Door Roasters", "Cedar & Sons Coffee"] })),
    ).toEqual({
      title: "Blue Door, Cedar & Sons",
      sub: "Yours when you have the coffee",
    });
    expect(pointsSay(row({ what: "refunded" })).title).toBe("Cedar & Sons, refunded");
    expect(pointsSay(row({ what: "used", shops: [] })).title).toBe("Used at checkout");
  });

  it("writes a sign before a number that changed something", () => {
    expect([21, 0, -50].map(signed)).toEqual(["+21", "0", "−50"]);
  });

  it("counts to the next dollar", () => {
    expect(nextDollar(184, 50)).toEqual({ more: 16, at: 200, cents: 400 });
    expect(nextDollar(200, 50)).toEqual({ more: 50, at: 250, cents: 500 });
    expect(nextDollar(-10, 50)).toEqual({ more: 60, at: 50, cents: 100 });
  });
});
