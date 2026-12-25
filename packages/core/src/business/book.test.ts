import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, plainDate } from "../shared/plain-date";
import { openBook } from "./book";
import { batches, GUJI, HOUSE, monthly, smallShop, sold, TODAY, typed, WEEK } from "./small-shop";

const day = plainDate;
/** Green for 340 g of House: 340 / 453.59237 / 0.8 lb, at $4.80. */
const HOUSE_BEANS = (340 / 453.59237 / 0.8) * 480;
const covered = (place: "counter" | "website" = "counter", from: string = WEEK) => ({
  place,
  from: day(from),
  until: addDays(day(from), 6),
});

describe("one week of a small shop", () => {
  it("adds up: ten bags, their beans, their bags, and the rent", () => {
    const book = openBook(
      smallShop({ sold: [sold("2027-04-07", 10)], covered: [covered()], regular: [monthly("Rent", 36_500)] }),
    );
    const w = book.week(WEEK);
    expect(w.sales).toBe(18_000);
    expect(w.beans).toBe(Math.round(HOUSE_BEANS * 10));
    expect(w.packaging).toBe(700);
    // $365 a month are $4,380 a year, $12 a day, $84 a week.
    expect(w.shop).toBe(8_400);
    expect(w.kept).toBe(18_000 - w.beans - 700 - 8_400);
    expect(w).toMatchObject({ missing: [], about: false, retailBags: 10 });
    expect(w.places).toHaveLength(1);
    expect(w.places[0]).toMatchObject({ place: "counter", how: "file", bags: 10 });
  });

  it("makes bags from one typed number: the mix of the eight weeks before", () => {
    const before = [
      sold("2027-03-30", 30),
      sold("2027-03-31", 10, { coffeeId: "guji", cents: cents(22_000) }),
    ];
    const book = openBook(
      smallShop({ sold: before, covered: [covered("counter", "2027-03-29")], typed: [typed(WEEK, 76_000)] }),
    );
    const w = book.week(WEEK);
    // $760 brought forty bags the week before, so $760 are about forty bags now.
    expect(Math.round(w.retailBags)).toBe(40);
    expect(w.beans).toBe(book.week(day("2027-03-29")).beans);
    expect(w).toMatchObject({ about: true, missing: [] });
  });

  it("takes one bag of each coffee as the mix while nobody has sold anything", () => {
    const w = openBook(smallShop({ typed: [typed(WEEK, 40_000)] })).week(WEEK);
    // $18 and $22: $400 are ten of each.
    expect(w.retailBags).toBeCloseTo(20, 5);
    expect(w.packaging).toBe(1400);
  });

  it("gives a café more beans for its dollar, in bags of its own size", () => {
    const usual = openBook(smallShop({ typed: [typed(WEEK, 40_000, { place: "wholesale" })] })).week(WEEK);
    const retail = openBook(smallShop({ typed: [typed(WEEK, 40_000)] })).week(WEEK);
    expect(usual.beans).toBeGreaterThan(retail.beans * 1.99);
    // $9 a pound: $400 are 44.4 lb, about nine bags of five pounds.
    const known = openBook(
      smallShop({
        typed: [typed(WEEK, 40_000, { place: "wholesale" })],
        wholesale: { centsPerLb: cents(900), bagLb: 5, packaging: cents(120) },
      }),
    ).week(WEEK);
    expect(known.wholesaleBags).toBe(9);
    expect(known.roastedLb).toBeCloseTo(400 / 9, 5);
    expect(known.packaging).toBe(Math.round((400 / 9 / 5) * 120));
    expect(known.retailBags).toBe(0);
  });

  it("takes a refund off the money, and leaves the beans gone", () => {
    const rows = [sold("2027-04-07", 10), sold("2027-04-08", 0, { cents: cents(-1800) })];
    const w = openBook(smallShop({ sold: rows, covered: [covered()] })).week(WEEK);
    expect([w.sales, w.retailBags, w.beans]).toEqual([16_200, 10, Math.round(HOUSE_BEANS * 10)]);
  });

  it("counts coffee that nobody paid for, with its bags", () => {
    const facts = { sold: [sold("2027-04-07", 10)], covered: [covered()] };
    const without = openBook(smallShop(facts)).week(WEEK);
    const pound = { on: day("2027-04-09"), coffeeId: "house", pounds: 1 };
    const w = openBook(smallShop({ ...facts, notSold: [pound] })).week(WEEK);
    // One pound roasted took 1.25 lb of green, $6.00, and would have been 1.33 bags of 70 cents.
    expect(w.notSold).toBe(Math.round(600 + (453.59237 / 340.194) * 70));
    expect(without.kept - w.kept).toBe(w.notSold);
  });

  it("takes fees by the order and boxes by the parcel", () => {
    const w = openBook(
      smallShop({
        sold: [sold("2027-04-07", 10, { place: "website" })],
        covered: [covered("website")],
        orders: [{ on: day("2027-04-07"), place: "website", orders: 8, mailed: 6, freePostage: 2 }],
        rates: {
          counter: { rateBps: 0, fixed: cents(0), box: cents(0), freePostage: cents(0) },
          website: { rateBps: 290, fixed: cents(30), box: cents(62), freePostage: cents(810) },
        },
      }),
    ).week(WEEK);
    expect(w.fees).toBe(522 + 240);
    expect(w.postage).toBe(6 * 62 + 2 * 810);
  });

  it("knows Hereabouts to the cent, with what a refund gave back", () => {
    const w = openBook(
      smallShop({
        sold: [
          sold("2027-04-07", 2, { place: "hereabouts" }),
          sold("2027-04-08", 1, { place: "hereabouts", isNewBag: true, cents: cents(0) }),
        ],
        here: [
          { on: day("2027-04-07"), orders: 2, fees: cents(530), postage: cents(400), refunded: cents(0) },
          { on: day("2027-04-08"), orders: 0, fees: cents(-90), postage: cents(0), refunded: cents(600) },
        ],
      }),
    ).week(WEEK);
    expect(w).toMatchObject({ sales: 3_000, fees: 440, postage: 400, missing: [] });
    // The new bag for one that went wrong took beans, too.
    expect(w.beans).toBe(Math.round(HOUSE_BEANS * 3));
    // Nobody wanted it, so it is no bag that was sold.
    expect(w.places[0]).toMatchObject({ how: "live", orders: 2, bags: 2 });
  });
});

describe("what is missing", () => {
  const sales = [sold("2027-03-24", 10), sold("2027-03-31", 10)];
  const files = [covered("counter", "2027-03-22"), covered("counter", "2027-03-29")];

  it("is not a zero until somebody says so", () => {
    const open = openBook(smallShop({ sold: sales, covered: files })).week(WEEK);
    expect(open).toMatchObject({ missing: ["counter"], sales: 0 });
    const closed = openBook(smallShop({ sold: sales, covered: files, typed: [typed(WEEK, 0)] })).week(WEEK);
    expect(closed).toMatchObject({ missing: [], sales: 0 });
  });

  it("knows each day of it, and never a day that is not over", () => {
    const book = openBook(
      smallShop({ sold: sales, covered: files, typed: [typed(WEEK, 9_000, { days: 5 })] }),
    );
    expect(book.gaps("counter", "coffee", WEEK, addDays(WEEK, 6))).toEqual(["2027-04-10", "2027-04-11"]);
    expect(book.gaps("counter", "coffee", TODAY, addDays(TODAY, 6))).toEqual([]);
  });

  it("does not ask about a place that was closed for four weeks", () => {
    const zeros = [0, 7, 14, 21, 28].map((n) => typed(addDays(day("2027-03-01"), n), 0));
    const book = openBook(
      smallShop({ sold: [sold("2027-02-24", 5)], covered: [covered("counter", "2027-02-22")], typed: zeros }),
    );
    expect(book.week(day("2027-04-05")).missing).toEqual([]);
  });

  it("does not ask about a place where nothing was ever sold", () => {
    const book = openBook(smallShop({ sold: sales, covered: files, typed: [typed(WEEK, 9_000)] }));
    expect(book.week(WEEK).missing).toEqual([]);
    expect(book.sellsAt("website")).toBe(false);
  });

  it("counts a number over several days by its days", () => {
    // $1,000 for ten days: April 1 to 10. Six of them are in the week from April 5 on.
    const book = openBook(smallShop({ typed: [typed("2027-04-01", 100_000, { days: 10 })] }));
    expect(book.week(WEEK).sales).toBe(60_000);
    expect(book.month("2027-04").sales).toBe(100_000);
  });
});

describe("a week that is over keeps its number", () => {
  const facts = {
    sold: [sold("2027-03-24", 10), sold("2027-04-07", 10)],
    covered: [covered(), covered("counter", "2027-03-22")],
  };
  const weighed = { ...HOUSE, lossFrom: "weighed" as const, lossBps: 1700 };

  it("when new batches say that the roaster takes less", () => {
    const old = batches("2027-03-01", Array(8).fill(2000));
    const fresh = batches("2027-03-29", Array(30).fill(1700));
    const before = openBook(smallShop({ ...facts, coffees: [weighed, GUJI], batches: old }));
    const after = openBook(smallShop({ ...facts, coffees: [weighed, GUJI], batches: [...old, ...fresh] }));
    const march = day("2027-03-22");
    expect(after.week(march).beans).toBe(before.week(march).beans);
    expect(after.lossAt("house", day("2027-05-03"))).toBe(1700);
    // Fewer than six batches say nothing. Then the table for a dark roast stands.
    expect(after.lossAt("house", day("2027-03-01"))).toBe(2000);
    expect(after.lossAt("guji", march)).toBe(1200);
  });

  it("but a typed loss counts for all of them", () => {
    const book = openBook(smallShop({ ...facts, batches: batches("2027-03-01", Array(20).fill(1500)) }));
    expect(book.lossAt("house", WEEK)).toBe(2000);
  });

  it("when green gets dearer", () => {
    const lots = smallShop().lots.map((l) =>
      l.id === "brazil"
        ? {
            ...l,
            arrived: [...l.arrived, { arrivedOn: day("2027-04-01"), pounds: 0, centsPerLb: cents(600) }],
          }
        : l,
    );
    const book = openBook(smallShop({ ...facts, lots }));
    expect(book.week(day("2027-03-22")).beans).toBe(Math.round(HOUSE_BEANS * 10));
    expect(book.week(WEEK).beans).toBe(Math.round((HOUSE_BEANS * 10 * 600) / 480));
  });
});

describe("drinks, and files that know about them", () => {
  const drinks = { sells: true, costBps: 3000 };
  const bags = { sold: [sold("2027-04-07", 10)], covered: [covered()] };
  const latte = {
    on: day("2027-04-08"),
    place: "counter" as const,
    what: "drinks_and_food" as const,
    cents: cents(50_000),
  };

  it("help to pay the rent on a line of their own", () => {
    const w = openBook(smallShop({ ...bags, other: [latte], drinks })).week(WEEK);
    expect(w.drinks).toEqual({ sales: 50_000, left: 35_000 });
    expect(w.sales).toBe(18_000);
    expect(w.kept).toBe(w.afterBags + 35_000);
  });

  it("are missing only where a file or a number said something about them before", () => {
    const typedBefore = typed("2027-03-29", 40_000, { what: "drinks_and_food" });
    const open = openBook(smallShop({ ...bags, typed: [typedBefore], drinks }));
    // The file of this week holds no drinks, so it does not speak for them.
    expect(open.week(WEEK).missing).toEqual(["drinks"]);
    const spoken = openBook(smallShop({ ...bags, typed: [typedBefore], other: [latte], drinks }));
    expect(spoken.week(WEEK).missing).toEqual([]);
    expect(spoken.otherFromFiles("drinks_and_food", WEEK, addDays(WEEK, 6))).toBe(50_000);
    expect(spoken.otherFromFiles("goods", WEEK, addDays(WEEK, 6))).toBeNull();
  });
});

describe("the shelf", () => {
  it("is the last count, what came since, less what went into the roaster", () => {
    const lots = [
      {
        id: "brazil",
        name: "Brazil",
        arrived: [
          { arrivedOn: day("2027-02-01"), pounds: 300, centsPerLb: cents(480) },
          { arrivedOn: day("2027-04-06"), pounds: 132, centsPerLb: cents(500) },
        ],
        counts: [{ on: day("2027-03-31"), pounds: 100 }],
      },
    ];
    const book = openBook(smallShop({ lots, batches: batches("2027-04-02", [2000, 2000, 2000]) }));
    expect(book.onHand("brazil", day("2027-03-31"))).toBe(100);
    expect(book.onHand("brazil", day("2027-04-03"))).toBe(60);
    expect(book.onHand("brazil", TODAY)).toBe(100 - 60 + 132);
    expect(book.onHand("somewhere", TODAY)).toBeNull();
  });
});
