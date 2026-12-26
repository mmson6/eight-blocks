import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, plainDate } from "../shared/plain-date";
import { holds } from "../testing/holds";
import {
  ALL_GOALS,
  COUNTS_FROM,
  nextStanding,
  periodsBefore,
  type ScoredOrder,
  type ShopRecord,
  scoreOf,
  standingOf,
  standsAt,
} from "./scorecard";

const TODAY = plainDate("2027-04-15");
const [NOW, BEFORE, EARLIER] = periodsBefore(TODAY);
const NONE = new Set<never>();

/** So many orders in this period, and of these so many late, cancelled by the shop, or with a mistake. */
function period(
  day: string,
  o: {
    orders?: number;
    late?: number;
    cancelled?: number;
    mistakes?: number;
    asked?: number;
    silent?: number;
  },
): ShopRecord {
  const on = plainDate(day);
  const { orders = 40, late = 0, cancelled = 0, mistakes = 0, asked = 0, silent = 0 } = o;
  return {
    orders: Array.from({ length: orders }, (_, i): ScoredOrder => {
      const isLate = i < late;
      const isCancelled = i >= late && i < late + cancelled;
      return {
        number: `${day}-${i}`,
        promisedOn: on,
        doneOn: isCancelled ? null : addDays(on, isLate ? 1 : 0),
        cancelledByShop: isCancelled,
      };
    }),
    mistakes: Array.from({ length: mistakes }, (_, i) => ({
      number: `${day}-${orders - 1 - i}`,
      kind: "wrong_grind",
      on,
    })),
    questions: Array.from({ length: asked }, (_, i) => ({
      number: `${day}-${i}`,
      on,
      minutes: i < silent ? null : 60 * (i + 1),
      inTime: i >= silent,
    })),
  };
}
const together = (...all: ShopRecord[]): ShopRecord => ({
  orders: all.flatMap((r) => r.orders),
  mistakes: all.flatMap((r) => r.mistakes),
  questions: all.flatMap((r) => r.questions),
});
const scored = (record: ShopRecord) =>
  [NOW, BEFORE, EARLIER].map((p) => scoreOf(record, p, NONE)) as unknown as Parameters<typeof standingOf>[0];
const standing = (record: ShopRecord) => standingOf(scored(record));

describe("the scorecard", () => {
  it("looks at thirty days until yesterday, and at the two periods before", () => {
    expect([NOW, BEFORE, EARLIER]).toEqual([
      { from: "2027-03-16", until: "2027-04-14" },
      { from: "2027-02-14", until: "2027-03-15" },
      { from: "2027-01-15", until: "2027-02-13" },
    ]);
  });

  it("says what the drawing says: 33 orders, one late, one mistake", () => {
    const s = scoreOf(period("2027-04-07", { orders: 33, late: 1, mistakes: 1, asked: 3 }), NOW, NONE);
    expect(s.orders).toBe(33);
    expect(s.goals.on_time).toEqual({ of: 33, misses: 1, bps: 9697, met: true });
    expect(s.goals.cancelled).toEqual({ of: 33, misses: 0, bps: 0, met: true });
    // 3% would be above the goal of 2%. One alone never counts.
    expect(s.goals.mistakes).toEqual({ of: 33, misses: 1, bps: 303, met: true });
    expect(s.late).toEqual(["2027-04-07-0"]);
    expect(s.answerMinutes).toBe(120);
  });

  it.each([
    [{ orders: 40, late: 2 }, "on_time", true],
    [{ orders: 40, late: 3 }, "on_time", false],
    [{ orders: 40, cancelled: 1 }, "cancelled", true],
    [{ orders: 79, cancelled: 2 }, "cancelled", false],
    [{ orders: 80, cancelled: 2 }, "cancelled", true],
    [{ orders: 99, mistakes: 2 }, "mistakes", false],
    [{ orders: 100, mistakes: 2 }, "mistakes", true],
    [{ asked: 5, silent: 1 }, "answers", true],
    [{ asked: 19, silent: 2 }, "answers", false],
    [{ asked: 20, silent: 2 }, "answers", true],
  ] as const)("%o: %s is met: %s", (o, goal, met) => {
    expect(scoreOf(period("2027-04-07", o), NOW, NONE).goals[goal].met).toBe(met);
  });

  it("counts an order that is not there on its day as late, and one that the shop cancelled only as cancelled", () => {
    const day = plainDate("2027-04-07");
    const order = { number: "HB-1", promisedOn: day, doneOn: null, cancelledByShop: false };
    const record = (o: ScoredOrder): ShopRecord => ({ orders: [o], mistakes: [], questions: [] });
    expect(scoreOf(record(order), NOW, NONE).late).toEqual(["HB-1"]);
    const cancelled = scoreOf(record({ ...order, cancelledByShop: true }), NOW, NONE);
    expect(cancelled.late).toEqual([]);
    expect(cancelled.cancelled).toEqual(["HB-1"]);
    expect(cancelled.goals.on_time.bps).toBeNull();
  });

  it("does not count “it was not ready” twice, and leaves out a storm", () => {
    const day = plainDate("2027-04-07");
    const record: ShopRecord = {
      orders: [{ number: "HB-1", promisedOn: day, doneOn: addDays(day, 1), cancelledByShop: false }],
      mistakes: [
        { number: "HB-1", kind: "not_ready", on: day },
        { number: "HB-2", kind: "not_ready", on: day },
      ],
      questions: [{ number: "HB-1", on: day, minutes: null, inTime: false }],
    };
    expect(scoreOf(record, NOW, NONE).mistakes.map((m) => m.number)).toEqual(["HB-2"]);
    const storm = scoreOf(record, NOW, new Set([day]));
    expect(storm).toMatchObject({ orders: 0, late: [], mistakes: [], answerMinutes: null });
  });

  it("warns once, puts behind the others after two, and shows it only to its own customers after three", () => {
    const bad = { late: 5 };
    const now = period("2027-04-07", bad);
    const before = period("2027-03-07", bad);
    const earlier = period("2027-02-07", bad);
    expect(standing(period("2027-04-07", {}))).toBe("good");
    expect(standing(now)).toBe("warned");
    expect(standing(together(now, before))).toBe("behind");
    expect(standing(together(now, before, earlier))).toBe("hidden");
    // Good again as soon as the last thirty days are.
    expect(standing(together(period("2027-04-07", {}), before, earlier))).toBe("good");
    // A month between them with too few orders is no miss.
    expect(standing(together(now, period("2027-03-07", { orders: 19, late: 9 }), earlier))).toBe("warned");
    expect(standing(period("2027-04-07", { orders: 19, late: 9 }))).toBe("too_new");
  });

  it("keeps somebody behind until the last thirty days are good", () => {
    expect(nextStanding(null, "behind")).toBe("behind");
    expect(nextStanding("good", "warned")).toBe("warned");
    expect(nextStanding("behind", "warned")).toBe("behind");
    expect(nextStanding("behind", "hidden")).toBe("hidden");
    expect(nextStanding("hidden", "behind")).toBe("hidden");
    expect(nextStanding("hidden", "warned")).toBe("hidden");
    expect(nextStanding("hidden", "good")).toBe("good");
    expect(nextStanding("behind", "too_new")).toBe("too_new");
  });

  it("does nothing by itself for the first ten shops of a city", () => {
    expect(standsAt("behind", 10)).toBe("with_others");
    expect(standsAt("behind", 11)).toBe("behind");
    expect(standsAt("hidden", 11)).toBe("hidden");
    expect(standsAt("warned", 50)).toBe("with_others");
    expect(standsAt("too_new", 50)).toBe("with_others");
  });

  it("never gets worse when an order more goes right", async () => {
    const some = fc.record({
      orders: fc.integer({ min: COUNTS_FROM, max: 300 }),
      late: fc.integer({ min: 0, max: 10 }),
      cancelled: fc.integer({ min: 0, max: 10 }),
      mistakes: fc.integer({ min: 0, max: 10 }),
    });
    await holds([some], (o) => {
      const a = scoreOf(period("2027-04-07", o), NOW, NONE);
      const b = scoreOf(period("2027-04-07", { ...o, orders: o.orders + 1 }), NOW, NONE);
      for (const g of ALL_GOALS) if (a.goals[g].met) expect(b.goals[g].met).toBe(true);
    });
  });
});
