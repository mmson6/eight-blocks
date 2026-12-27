import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, type PlainDate, plainDate } from "../shared/plain-date";
import { monthly, NOTHING_PLANNED, smallShop, sold, typed, WEEK } from "../testing/small-shop";
import { type Book, openBook } from "./book";
import { incomeTaxFor, incomeTaxParts } from "./income-tax";
import { coffeeWord, coffeeWords } from "./names";
import { cashShare, growth, monthsOfYear, yearOf } from "./outlook";
import { type SeasonStep, seasonPlan } from "./season-plan";

const day = plainDate;
const FIRST = day("2026-01-05");

/** A shop that sold so many bags of House in each week, every Wednesday, from that Monday until last week. */
function weeks(bags: (monday: PlainDate) => number, from = FIRST): Book {
  const mondays: PlainDate[] = [];
  for (let m = from; m <= WEEK; m = addDays(m, 7)) mondays.push(m);
  return openBook(
    smallShop({
      sold: mondays.map((m) => sold(addDays(m, 2), bags(m))),
      covered: mondays.map((m) => ({ place: "counter" as const, from: m, until: addDays(m, 6) })),
      regular: [monthly("Rent", 73_000)],
    }),
  );
}
/** 100 bags a week, 70 in summer, 200 before Christmas, 10 between the years, and a fifth more since January. */
const usualYear = (m: PlainDate): number => {
  if (m >= "2027-01-01") return 120;
  if (m === "2026-12-28") return 10;
  if (m >= "2026-11-02") return 200;
  return m >= "2026-06-01" && m < "2026-08-31" ? 70 : 100;
};
const busy = {
  printerDays: 21,
  importerDays: 14,
  machine: { largestLb: 20, batchesADay: 8 },
  roastDaysAWeek: 1,
  lastRoast: day("2027-12-16"),
};

describe("dates worked back from December", () => {
  const book = weeks(usualYear);
  const plan = seasonPlan(book, busy);
  const step = <K extends SeasonStep["what"]>(what: K) =>
    plan?.steps.find((s): s is Extract<SeasonStep, { what: K }> => s.what === what);

  it("knows last year, month by month", () => {
    expect(plan).toMatchObject({ year: 2026, summerPercent: expect.any(Number) as number });
    expect(plan?.months).toHaveLength(12);
    // Four Wednesdays with 200 bags, and the one between the years.
    expect(plan?.months[11]).toEqual({ month: "2026-12", bags: 810 });
    // Thirteen Wednesdays of 70 bags in June, July and August are 303 a month.
    expect(plan?.months.slice(5, 8).map((m) => m.bags)).toEqual([280, 350, 280]);
    const average = plan?.average ?? 0;
    expect(plan?.summerPercent).toBe(Math.round((910 / 3 / average - 1) * 100));
  });

  it("orders bags six weeks before December, and as long before that as the printer needs", () => {
    // December 1 less 42 and 21 days is Wednesday, September 29.
    expect(step("order_bags")).toEqual({
      what: "order_bags",
      on: "2027-09-27",
      weeks: 3,
      bagsLastDecember: 810,
    });
  });

  it("orders green for the eight weeks of a year ago, a fifth more, at its price", () => {
    // 100 bags and seven times 200. A bag takes 0.937 lb of green at $4.80.
    const pounds = 1500 * (340 / 453.59237 / 0.8);
    expect(growth(book)).toBeCloseTo(0.2, 5);
    expect(step("order_green")).toMatchObject({
      on: "2027-10-18",
      lastYearLb: Math.round(pounds / 10) * 10,
      growthPercent: 20,
      planLb: 1700,
      // 1,700 lb at $4.80 are $8,160.
      cents: 820_000,
    });
    expect(step("order_green")?.usualLb).toBeLessThan(1410);
  });

  it("asks for more roast days from the first week that does not fit into the machine", () => {
    // 200 bags and a fifth more are 225 lb, and one day with eight batches roasts 160.
    expect(step("more_roast_days")).toEqual({ what: "more_roast_days", on: "2027-11-08", batchesADay: 8 });
    const roomy = seasonPlan(book, { ...busy, roastDaysAWeek: 2 });
    expect(roomy?.steps.map((s) => s.what)).not.toContain("more_roast_days");
    const without = seasonPlan(book, { ...busy, machine: null });
    expect(without?.steps.map((s) => s.what)).not.toContain("more_roast_days");
  });

  it("puts everything in its order, with the last roast and a week off", () => {
    expect(plan?.steps.map((s) => s.what)).toEqual([
      "order_bags",
      "order_green",
      "gift_set",
      "more_roast_days",
      "last_roast",
      "week_off",
    ]);
    expect(step("week_off")).toEqual({
      what: "week_off",
      on: "2027-12-26",
      leftLastYear: book.week(day("2026-12-28")).kept,
    });
    // Nobody ships before Christmas, and the week between the years was like any other.
    const steady = seasonPlan(
      weeks(() => 100),
      { ...busy, lastRoast: null },
    );
    expect(steady?.steps.map((s) => s.what)).toEqual(["order_bags", "order_green", "gift_set"]);
  });

  it("says nothing before there is a year, or when nothing was sold in it", () => {
    expect(
      seasonPlan(
        weeks(() => 100, day("2026-02-02")),
        busy,
      ),
    ).toBeNull();
    expect(
      seasonPlan(
        weeks(() => 0),
        busy,
      ),
    ).toBeNull();
    expect(monthsOfYear(openBook(smallShop()))).toBeNull();
    // Thirteen weeks now, and nothing to compare them with.
    expect(growth(weeks(() => 100, day("2026-12-07")))).toBeNull();
    expect(growth(weeks(() => 100, day("2027-03-01")))).toBeNull();
    expect(growth(weeks((m) => (m < "2027-01-01" ? 0 : 100)))).toBeNull();
  });
});

describe("how a year goes", () => {
  it("moves a week halfway to what the year before was, because one year can be luck", () => {
    const year = yearOf(weeks(usualYear), NOTHING_PLANNED);
    const mean = (year?.year ?? []).reduce((n, w) => n + w.retailBags, 0) / 52;
    expect(year?.at(day("2027-11-22"))).toBeCloseTo(1 + (200 / mean - 1) / 2, 5);
    expect(year?.at(day("2027-07-05"))).toBeCloseTo(1 + (70 / mean - 1) / 2, 5);
  });

  it("counts a week fully that comes every year", () => {
    const market = (m: PlainDate) => (m === "2026-05-04" ? 400 : 100);
    const once = yearOf(weeks(market), NOTHING_PLANNED);
    const again = yearOf(weeks(market), { ...NOTHING_PLANNED, everyYear: [day("2026-05-09")] });
    const mean = (51 * 100 + 400) / 52;
    expect(again?.at(day("2027-05-03"))).toBeCloseTo(400 / mean, 5);
    // Half of the average with the weeks beside it.
    expect(once?.at(day("2027-05-03"))).toBeCloseTo(1 + (600 / 3 / mean - 1) / 2, 5);
  });

  it("takes the last 52 weeks when the calendar year is not whole, and says nothing with too many holes", () => {
    const from = day("2026-04-13");
    expect(
      yearOf(
        weeks(() => 100, from),
        NOTHING_PLANNED,
      )?.year[0]?.from,
    ).toBe(from);
    expect(
      yearOf(
        weeks(() => 100, addDays(from, 7)),
        NOTHING_PLANNED,
      ),
    ).toBeNull();
    expect(yearOf(openBook(smallShop()), NOTHING_PLANNED)).toBeNull();
    expect(
      yearOf(
        weeks(() => 0),
        NOTHING_PLANNED,
      ),
    ).toBeNull();
    // One number in April 2026, one now, and nothing between them.
    const holes = openBook(smallShop({ typed: [typed("2026-04-06", 90_000), typed(WEEK, 90_000)] }));
    expect(yearOf(holes, NOTHING_PLANNED)).toBeNull();
  });

  it("knows how much of a week comes at its end, for the days on which the bank gets it", () => {
    // Everything on a Wednesday.
    expect(cashShare(weeks(() => 100)).weekend).toBe(0);
    const friday = openBook(
      smallShop({
        sold: [sold("2027-04-07", 25), sold("2027-04-09", 75)],
        covered: [{ place: "counter", from: WEEK, until: addDays(WEEK, 6) }],
      }),
    );
    expect(cashShare(friday).weekend).toBe(0.75);
    // One number for a week says nothing about its days, and without any week the usual share stands.
    expect(cashShare(openBook(smallShop({ typed: [typed(WEEK, 90_000)] }))).weekend).toBe(0.64);
    expect(cashShare(openBook(smallShop())).weekend).toBe(0.64);
  });
});

describe("income tax, four times a year", () => {
  const parts = incomeTaxParts(2027);

  it("has its days, moved to the next workday", () => {
    expect(parts.map((p) => [p.from, p.until, p.dueOn])).toEqual([
      ["2027-01-01", "2027-03-31", "2027-04-15"],
      ["2027-04-01", "2027-05-31", "2027-06-15"],
      ["2027-06-01", "2027-08-31", "2027-09-15"],
      // January 15, 2028 is a Saturday, and the Monday after it Martin Luther King's.
      ["2027-09-01", "2027-12-31", "2028-01-17"],
    ]);
    expect(incomeTaxParts(2027, [day("2028-01-17")])[3]?.dueOn).toBe("2028-01-18");
  });

  it("takes a share of what was kept, and of a usual week for each one to come", () => {
    const book = weeks(() => 100);
    const kept = book.week(WEEK).kept;
    const [first, second, third] = parts;
    if (!first || !second || !third) throw new Error("four parts");
    const near = (weeksOfIt: number) => Math.round((kept * weeksOfIt * 0.25) / 1000) * 1000;
    // Twelve Mondays from January 4 to March 29 are in the first part, and none is to come: thirteen in all.
    expect(incomeTaxFor(book, first, 2500)).toBe(near(13));
    // One week of the second part is known, from April 5 on, and seven are left until May 31.
    expect(incomeTaxFor(book, second, 2500)).toBe(near(8));
    // The third one has not begun. It has thirteen weeks.
    expect(incomeTaxFor(book, third, 2500)).toBe(near(13));
    expect(incomeTaxFor(book, first, 0)).toBe(cents(0));
  });
});

describe("the word that people in the shop say", () => {
  it.each([
    ["Ethiopia Guji Hambela", "Guji"],
    ["Brazil Cerrado", "Brazil"],
    ["Costa Rica Tarrazu Lava", "Tarrazu"],
    ["House Espresso", "House"],
    ["Swiss Water Decaf Colombia", "Decaf"],
    ["Kenya Nyeri, washed (new crop)", "Kenya"],
    ["Guji", "Guji"],
  ])("%s is %s", (name, word) => {
    expect(coffeeWord(name)).toBe(word);
  });

  it("two with the same word both keep their whole name", () => {
    const word = coffeeWords([
      { id: "a", name: "Ethiopia Guji Hambela" },
      { id: "b", name: "Ethiopia Guji Shakiso" },
      { id: "c", name: "House Espresso" },
    ]);
    expect([word("a"), word("b"), word("c"), word("gone")]).toEqual([
      "Ethiopia Guji Hambela",
      "Ethiopia Guji Shakiso",
      "House",
      "",
    ]);
  });
});
