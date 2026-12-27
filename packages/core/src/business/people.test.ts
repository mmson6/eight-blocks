import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, plainDate } from "../shared/plain-date";
import { COMES_BACK_WEEKS, ENOUGH_PEOPLE, type PersonOfShop, type Purchase, whoComesBack } from "./people";

const TODAY = plainDate("2027-04-15");
/** Bought so many days ago. */
const bought = (person: string, daysAgo: number, o: Partial<Purchase> = {}): Purchase => ({
  person,
  on: addDays(TODAY, -daysAgo),
  by: "website",
  cents: cents(1800),
  bags: [{ coffeeId: "house", grams: 340, quantity: 1 }],
  ...o,
});
const every = (person: string, days: number, times: number, lastDaysAgo: number) =>
  Array.from({ length: times }, (_, i) => bought(person, lastDaysAgo + i * days));
const persons = new Map<string, PersonOfShop>([
  ["nora", { id: "nora", name: "Nora Webb", mayWrite: true, follows: false }],
]);
const quiet = (list: readonly Purchase[]) => whoComesBack(list, persons, TODAY).quiet;

describe("a regular who has gone quiet", () => {
  it("is away twice as long as usual, and longer than ever", () => {
    expect(quiet(every("nora", 14, 8, 27))).toEqual([]);
    const [nora] = quiet(every("nora", 14, 8, 28));
    expect(nora).toMatchObject({
      person: "nora",
      name: "Nora Webb",
      mayWrite: true,
      everyDays: 14,
      lastOn: addDays(TODAY, -28),
      usual: { coffeeId: "house", grams: 340, quantity: 1 },
      bags: 8,
    });
  });
  it("is not somebody who has been away as long before", () => {
    const comesAndGoes = [...every("nora", 14, 5, 30), ...every("nora", 14, 5, 130)];
    expect(quiet(comesAndGoes)).toEqual([]);
  });
  it("is not somebody who bought four times, or left long ago", () => {
    expect(quiet(every("nora", 14, 4, 40))).toEqual([]);
    expect(quiet(every("nora", 14, 8, 88))).toHaveLength(1);
    expect(quiet(every("nora", 14, 8, 89))).toEqual([]);
  });
  it("comes without a name when nobody told us one, and may not be written to", () => {
    expect(quiet(every("somebody", 7, 8, 20))).toMatchObject([{ name: null, mayWrite: false }]);
  });
  it("stands first when they buy the most", () => {
    const list = quiet([...every("few", 28, 6, 60), ...every("many", 7, 12, 16)]);
    expect(list.map((q) => q.person)).toEqual(["many", "few"]);
  });
});

describe("who comes back", () => {
  const crowd = (count: number, o: { back?: number; by?: Purchase["by"]; daysAgo?: number } = {}) =>
    Array.from({ length: count }, (_, i) => {
      const id = `${o.by ?? "website"}${i}`;
      const first = o.daysAgo ?? 200;
      return [
        bought(id, first, { by: o.by ?? "website" }),
        ...(i < (o.back ?? 0) ? [bought(id, first - 20, { by: o.by ?? "website" })] : []),
      ];
    }).flat();

  it("draws no line for a handful of people", () => {
    expect(whoComesBack(crowd(ENOUGH_PEOPLE - 1, { back: 10 }), persons, TODAY).curves).toEqual([]);
  });
  it("draws one for each way they were found", () => {
    const all = [...crowd(40, { back: 10 }), ...crowd(30, { back: 15, by: "eightblocks" })];
    const { curves, known } = whoComesBack(all, persons, TODAY);
    expect(known).toBe(70);
    expect(curves.map((c) => [c.by, c.people])).toEqual([
      ["website", 40],
      ["eightblocks", 30],
    ]);
    // They came back after twenty days: in no point of two weeks, in every point after that.
    expect(curves[0]?.points).toEqual([0, ...COMES_BACK_WEEKS.slice(1).map(() => 25)]);
    expect(curves[1]?.points[1]).toBe(50);
  });
  it("says nothing about weeks that are not over for enough of them", () => {
    const { curves } = whoComesBack(crowd(40, { back: 10, daysAgo: 45 }), persons, TODAY);
    expect(curves[0]?.points.slice(0, 4)).toEqual([0, 25, 25, null]);
  });
  it("counts the last eight weeks, a year, and what one of them spent", () => {
    const p = whoComesBack(
      [
        bought("a", 10),
        bought("a", 300),
        bought("b", 200),
        bought("c", 500),
        bought("d", 5, { by: "eightblocks" }),
      ],
      persons,
      TODAY,
    );
    expect(p).toMatchObject({
      known: 4,
      inYear: 3,
      inEightWeeks: 2,
      newInEightWeeks: 1,
      newFromEightBlocks: 1,
    });
    // Three people are no average.
    expect(p.spentInYear).toBeNull();
    // Forty people bought once, ten of them twice: fifty times $18.
    expect(whoComesBack(crowd(40, { back: 10 }), persons, TODAY).spentInYear).toBe((50 * 1800) / 40);
  });
});
