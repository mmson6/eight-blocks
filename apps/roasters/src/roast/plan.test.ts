import type { BatchAtWork, CoffeeAtWork, RoastPlan } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import {
  batchCount,
  batchesNow,
  greenIn,
  leftOver,
  lossSays,
  nextBatch,
  oddWeight,
  shareOut,
  shortOf,
  toWeigh,
  weighed,
} from "./plan";

const LB = 453.592_37;
const batch = (
  number: number,
  state: BatchAtWork["state"],
  more: Partial<BatchAtWork> = {},
): BatchAtWork => ({
  id: null,
  number,
  state,
  greenGrams: state === "checked" ? null : 4.9 * LB,
  roastedGrams: state === "weighed" ? 4.16 * LB : null,
  at: "2027-04-20T15:00:00Z",
  by: "Jamie",
  because: null,
  corrected: false,
  ...more,
});
const coffee = (more: Partial<CoffeeAtWork> = {}): CoffeeAtWork => ({
  id: "marcala",
  name: "Honduras Marcala",
  orders: 4,
  bags: 4,
  hereGrams: 4.25 * LB,
  extra: { website: 2.25 * LB, wholesale: 0, shelf: 0 },
  businessGrams: 10 * LB,
  isBlend: false,
  lastTime: null,
  grams: 16.5 * LB,
  lossBps: 1500,
  lossKnown: true,
  greenGrams: 19.6 * LB,
  batches: { count: 4, eachGrams: 4.9 * LB, extraGrams: 0 },
  madeOf: [],
  roasted: false,
  stepGrams: 340,
  look: { color: "amber", bag: null } as unknown as CoffeeAtWork["look"],
  decaf: false,
  done: [],
  range: { usualBps: 1510, lowBps: 1400, highBps: 1600 },
  without: false,
  ...more,
});
const guji = coffee({
  id: "guji",
  name: "Ethiopia Guji Hambela",
  greenGrams: 9.4 * LB,
  batches: { count: 2, eachGrams: 4.7 * LB, extraGrams: 0 },
});
const plan = (...coffees: CoffeeAtWork[]) =>
  ({ state: { is: "closed", isOver: false }, coffees }) as unknown as RoastPlan;

describe("which batch is next", () => {
  it("the first one that nobody has weighed, and what comes after it", () => {
    const some = coffee({ done: [batch(1, "weighed"), batch(2, "weighed"), batch(3, "in_work")] });
    const next = nextBatch(plan(some, guji));
    expect(next?.number).toBe(4);
    expect(next?.then).toBe("Then Guji Hambela, 2 × 4.7.");
    expect(batchesNow(some).states).toEqual(["done", "done", "in", "waits"]);
    expect(batchCount(plan(some, guji))).toEqual({ done: 2, of: 6 });
  });
  it("two of the same coffee", () => {
    expect(nextBatch(plan(coffee()))?.then).toBe("Then batch 2, the same again.");
  });
  it("without the size of their roaster what is left is one batch", () => {
    const unknown = coffee({ batches: null, done: [batch(1, "weighed", { greenGrams: 10 * LB })] });
    const now = batchesNow(unknown);
    expect(now.of).toBe(2);
    expect(toWeigh(now.each, "lb")).toBe("9.6");
    const all = batchesNow(coffee({ batches: null, done: [batch(1, "weighed", { greenGrams: 19.5 * LB })] }));
    expect(all.isDone).toBe(true);
  });
  it("one more than planned counts, too", () => {
    const more = coffee({
      batches: { count: 1, eachGrams: 4.9 * LB, extraGrams: 0 },
      done: [batch(1, "checked"), batch(2, "in_work")],
    });
    expect(batchesNow(more).of).toBe(2);
    expect(batchesNow(more).isDone).toBe(false);
  });
  it("green coffee in all: what is weighed as it was, and what is missing as it is planned now", () => {
    // Two of 4.9 lb are in. Then somebody wants less, and one of 6 lb is left.
    const changed = coffee({
      batches: { count: 3, eachGrams: 6 * LB, extraGrams: 0 },
      done: [batch(1, "weighed"), batch(2, "in_work")],
    });
    expect(greenIn(plan(changed)) / LB).toBeCloseTo(15.8);
    expect(greenIn(plan(coffee(), guji)) / LB).toBeCloseTo(29);
  });
  it("so much is left over if the smallest batch is more than what was ordered", () => {
    const small = coffee({ batches: { count: 1, eachGrams: 2.2 * LB, extraGrams: 540 } });
    const enough = coffee({ batches: { count: 1, eachGrams: 2.2 * LB, extraGrams: 150 } });
    expect(leftOver(plan(small, enough)).map((x) => x.grams)).toEqual([540]);
    expect(leftOver(plan(coffee({ ...small, roasted: true })))).toEqual([]);
  });
  it("everything is roasted, whatever was weighed", () => {
    expect(nextBatch(plan(coffee({ roasted: true })))).toBeNull();
    expect(batchesNow(coffee({ roasted: true })).isDone).toBe(true);
  });
});

describe("weights", () => {
  it("each scale in its own way", () => {
    expect([toWeigh(1087.2 * LB, "lb"), toWeigh(999.9 * LB, "lb")]).toEqual(["1,087", "999.9"]);
    expect([toWeigh(4.9 * LB, "lb"), toWeigh(4.9 * LB, "kg"), toWeigh(4.9 * LB, "g")]).toEqual([
      "4.9",
      "2.22",
      "2,223",
    ]);
    expect([weighed(4.9 * LB, "lb"), weighed(4.9 * LB, "g")]).toEqual(["4.90", "2223"]);
  });
  it("says at once what is not usual", () => {
    const usual = { usualBps: 1510, lowBps: 1400, highBps: 1600 };
    expect(lossSays(4.9, 4.16, usual)).toMatchObject({
      is: "usual",
      says: "Lost 15.1%. Usual for this coffee.",
    });
    expect(lossSays(4.7, 3.79, usual)).toMatchObject({ is: "more", says: "Lost 19.4%. Usual is 14 to 16%." });
    expect(lossSays(4.7, 4.5, usual).is).toBe("less");
    expect(lossSays(4.7, 4.8, usual).is).toBe("wrong");
    expect(lossSays(4.7, 4.1, null)).toMatchObject({ is: "unknown", says: "Lost 12.8%." });
  });
});

describe("a weight that cannot be right", () => {
  const usual = { usualBps: 1500, lowBps: 1400, highBps: 1600 };
  const odd = (greenLb: number, roastedLb: number, more: object = {}) =>
    oddWeight({ greenLb, roastedLb, planGrams: 4.9 * LB, usual, unit: "lb", ...more });
  it("nothing is odd about a normal batch, a small one, or one that lost too much and is asked about anyway", () => {
    expect(odd(4.9, 4.16)).toBeNull();
    expect(odd(2, 1.7)).toBeNull();
    expect(odd(4.9, 2)).toBeNull();
    expect(odd(49, 41, { planGrams: null })).toBeNull();
  });
  it("another unit on the scale: far more or far less than the plan", () => {
    const asks = "The plan says 4.9 lb of green coffee for this batch. Is the weight right?";
    expect(odd(49, 41.6)).toBe(asks);
    expect(odd(0.49, 0.42)).toBe(asks);
    expect(odd(49, 41.6, { unit: "kg" })).toContain("The plan says 2.22 kg");
  });
  it("hardly any loss, and a very large one while nobody knows what is usual", () => {
    expect(odd(4.9, 4.89)).toContain("It lost only 0.2%.");
    expect(odd(4.9, 2, { usual: null })).toContain("It lost 59.2%.");
  });
});

describe("it came out short", () => {
  const four = [1, 2, 3, 4].map((n) => batch(n, "weighed"));
  it("nothing is missing, or not everything is weighed", () => {
    expect(shortOf(coffee({ done: four }))).toBeNull();
    expect(shortOf(coffee({ done: four.slice(0, 3) }))).toBeNull();
    expect(shortOf(coffee({ done: [...four.slice(0, 3), batch(4, "checked")] }))).toBeNull();
  });
  it("one that got away is not packed, and the shelf goes without first", () => {
    const c = coffee({
      extra: { website: 0.75 * LB, wholesale: 0, shelf: 2.25 * LB },
      hereGrams: 5.25 * LB,
      businessGrams: 0,
      grams: 8.25 * LB,
      done: [
        batch(1, "weighed", { roastedGrams: 7.9 * LB }),
        batch(2, "weighed", { roastedGrams: 3, because: "got_away" }),
      ],
      batches: { count: 2, eachGrams: 4.7 * LB, extraGrams: 0 },
    });
    const short = shortOf(c);
    expect(short && Math.round((short.missingGrams / LB) * 16)).toBe(6);
    const parts = shareOut(c, short?.outGrams ?? 0);
    expect(parts.map((p) => [p.who, Number((p.getsGrams / LB).toFixed(2))])).toEqual([
      ["here", 5.25],
      ["website", 0.75],
      ["shelf", 1.5],
    ]);
  });
});
