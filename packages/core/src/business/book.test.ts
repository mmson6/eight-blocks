import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, plainDate } from "../shared/plain-date";
import { batches, GUJI, HOUSE, monthly, smallShop, sold, TODAY, typed, WEEK } from "../testing/small-shop";
import { openBook } from "./book";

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

  it("knows Eight Blocks to the cent, with what a refund gave back", () => {
    const w = openBook(
      smallShop({
        sold: [
          sold("2027-04-07", 2, { place: "eightblocks" }),
          sold("2027-04-08", 1, { place: "eightblocks", isNewBag: true, cents: cents(0) }),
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

describe("a set of two coffees", () => {
  const TASTING = {
    ...HOUSE,
    id: "set",
    name: "Tasting set",
    madeOf: [],
    lossBps: 0,
    sizes: [{ id: "s", label: "Set", grams: 226, price: cents(2000), packaging: null, onSale: true }],
    parts: [
      { coffeeId: "house", grams: 113 },
      { coffeeId: "guji", grams: 113 },
    ],
  };
  const gram = 1 / 453.59237;
  const beansOfSet = 113 * gram * (480 / 0.8 + 800 / 0.88);

  it("takes the beans of both, and a bag for each", () => {
    const book = openBook(
      smallShop({
        coffees: [HOUSE, GUJI, TASTING],
        sold: [sold("2027-04-07", 10, { coffeeId: "set", grams: 226, cents: cents(20_000) })],
        covered: [covered()],
      }),
    );
    const w = book.week(WEEK);
    expect(w.beans).toBe(Math.round(beansOfSet * 10));
    // No small bag has a price yet, and the nearest one is three times as large: twice the usual 70 cents.
    expect(w.packaging).toBe(1400);
    // Half of the set is Guji, so it went into the roaster too.
    expect(book.greenUsed("guji", addDays(WEEK, -1), addDays(WEEK, 6))).toBeCloseTo(
      (113 * gram * 10) / 0.88,
      5,
    );
    expect(book.greenUsed("house", addDays(WEEK, -1), addDays(WEEK, 6))).toBeCloseTo(
      (113 * gram * 10) / 0.8,
      5,
    );
  });

  it("can be tried out before it is saved", () => {
    const book = openBook(smallShop());
    const tried = book.bagAt(TASTING.parts, { place: "counter", price: cents(2000) });
    expect(tried?.beans).toBe(Math.round(beansOfSet));
    expect(tried?.packaging).toBe(140);
    expect(book.bagAt(TASTING.parts, { place: "counter" })).toBeNull();
    expect(book.bagAt([], { place: "counter", price: cents(2000) })).toBeNull();
    expect(
      book.bagAt([{ coffeeId: "gone", grams: 113 }], { place: "counter", price: cents(2000) }),
    ).toBeNull();
    // A set that holds itself has no end.
    const odd = { ...TASTING, parts: [{ coffeeId: "set", grams: 226 }] };
    expect(openBook(smallShop({ coffees: [odd] })).bagAt("set", { place: "counter" })).toBeNull();
  });
});

describe("one bag at one place", () => {
  const rates = {
    counter: { rateBps: 260, fixed: cents(15), box: cents(0), freePostage: cents(0) },
    website: { rateBps: 290, fixed: cents(30), box: cents(60), freePostage: cents(800) },
  };
  const file = {
    rates,
    sold: [sold("2027-04-07", 24, { place: "website" as const })],
    covered: [covered("website")],
    orders: [{ on: day("2027-04-07"), place: "website" as const, orders: 12, mailed: 9, freePostage: 3 }],
  };

  it("carries its part of the card fee, the box and free postage", () => {
    const web = openBook(smallShop(file)).bagAt("house", { place: "website" });
    // Two bags in an order: half of 30 cents. Nine of twelve are mailed in a box, three of them for free.
    expect(web?.card).toBe(Math.round(1800 * 0.029 + 15));
    expect(web?.postage).toBe(Math.round((0.75 * 60 + 0.25 * 800) / 2));
    const counter = openBook(smallShop(file)).bagAt("house", { place: "counter" });
    // Nobody told us how many bags are in a payment: 1.3.
    expect(counter?.card).toBe(Math.round(1800 * 0.026 + Math.round(15 / 1.3)));
    expect(counter?.postage).toBe(0);
  });

  it("knows our fee when somebody asks what a bag leaves here, and no card where we carry it", () => {
    const here = openBook(smallShop({ rates })).bagAt("house", {
      place: "eightblocks",
      commissionBps: 1000,
      card: { rateBps: 290, fixed: cents(30) },
    });
    expect(here?.commission).toBe(180);
    const cafe = openBook(smallShop({ rates })).bagAt("house", { place: "wholesale", price: cents(900) });
    expect(cafe?.card).toBe(0);
  });

  it("is nothing without a price, a size, or a price of its green", () => {
    const book = openBook(smallShop());
    expect(book.bagAt("house", { place: "counter", grams: 907 })).toBeNull();
    expect(book.bagAt("gone", { place: "counter" })).toBeNull();
    const noLot = { ...HOUSE, madeOf: [{ lotId: "somewhere", shareBps: 10_000 }] };
    expect(openBook(smallShop({ coffees: [noLot] })).bagAt("house", { place: "counter" })).toBeNull();
    const nothingIn = { ...HOUSE, madeOf: [] };
    expect(openBook(smallShop({ coffees: [nothingIn] })).bagAt("house", { place: "counter" })).toBeNull();
  });
});

describe("green, first in, first out", () => {
  const lots = [
    {
      id: "brazil",
      name: "Brazil",
      arrived: [
        { arrivedOn: day("2027-02-01"), pounds: 100, centsPerLb: cents(480) },
        { arrivedOn: day("2027-04-06"), pounds: 100, centsPerLb: cents(600) },
      ],
      counts: [],
    },
    { id: "bare", name: "Bare", arrived: [], counts: [] },
  ];
  const book = openBook(smallShop({ lots, batches: batches("2027-04-07", Array(5).fill(2000)) }));

  it("costs what the oldest pounds cost that are still there", () => {
    expect(book.greenPrice("brazil", day("2027-01-10"))).toBe(480);
    expect(book.greenPrice("brazil", day("2027-03-01"))).toBe(480);
    // 200 lb came and 20 went. Of the first hundred, 80 are left.
    expect(book.greenPrice("brazil", day("2027-04-07"))).toBe(480);
    // Five batches are 100 lb. The next pound is from the new bags.
    expect(book.greenPrice("brazil", TODAY)).toBe(600);
    expect(book.greenPrice("bare", TODAY)).toBeNull();
    expect(book.greenPrice("gone", TODAY)).toBeNull();
  });

  it("in a blend goes by its shares, and is unknown while one price is", () => {
    const blend = (second: string) =>
      openBook(
        smallShop({
          coffees: [
            {
              ...HOUSE,
              madeOf: [
                { lotId: "brazil", shareBps: 6000 },
                { lotId: second, shareBps: 4000 },
              ],
            },
          ],
        }),
      ).greenPerLb("house", WEEK);
    expect(blend("guji-green")).toBeCloseTo(0.6 * 480 + 0.4 * 800, 5);
    expect(blend("gone")).toBeNull();
  });

  it("takes for a coffee without a price what is usual at that place", () => {
    const facts = {
      sold: [
        sold("2027-04-06", 10),
        sold("2027-04-07", 1, { coffeeId: null, grams: null, cents: cents(1800) }),
      ],
      covered: [covered()],
    };
    const w = openBook(smallShop(facts)).week(WEEK);
    // $18 of something: as many beans as $18 of House.
    expect(w.beans).toBe(Math.round(HOUSE_BEANS * 11));
  });
});

describe("drinks and mugs of a month, and days", () => {
  it("add what was typed to what stands in files", () => {
    const row = (what: "drinks_and_food" | "goods", amount: number) => ({
      on: day("2027-03-20"),
      place: "counter" as const,
      what,
      cents: cents(amount),
    });
    const book = openBook(
      smallShop({
        other: [row("drinks_and_food", 30_000), row("goods", 4_500)],
        // Ten days, six of them in March.
        typed: [typed("2027-03-26", 100_000, { what: "drinks_and_food", days: 10 })],
      }),
    );
    expect(book.otherIn("2027-03")).toEqual({ drinks: 90_000, goods: 4_500 });
    expect(book.otherIn("2027-04")).toEqual({ drinks: 40_000, goods: 0 });
  });

  it("know the sales of a day only where somebody told us the day", () => {
    const facts = { sold: [sold("2027-04-07", 10), sold("2027-04-07", 2, { place: "website" as const })] };
    const files = [covered(), covered("website")];
    const book = openBook(smallShop({ ...facts, covered: files }));
    expect([book.salesOn(day("2027-04-07")), book.salesOn(day("2027-04-08"))]).toEqual([21_600, 0]);
    // Older weeks are kept without their days.
    expect(book.salesOn(day("2026-11-15"))).toBeNull();
    expect(book.leftByDay(day("2026-11-09"))).toBeNull();
    const oneNumber = openBook(smallShop({ typed: [typed(WEEK, 90_000)] }));
    expect(oneNumber.salesOn(day("2027-04-07"))).toBeNull();
  });

  it("names every month since the first number", () => {
    const book = openBook(smallShop({ sold: [sold("2027-01-20", 1)] }));
    expect(book.monthsWithNumbers()).toEqual(["2027-01", "2027-02", "2027-03", "2027-04"]);
    expect(openBook(smallShop()).monthsWithNumbers()).toEqual([]);
    expect(openBook(smallShop()).weeks(8)).toEqual([]);
  });

  it("knows its coffees and lots by their id", () => {
    const book = openBook(smallShop());
    expect([
      book.coffee("guji")?.name,
      book.coffee("gone"),
      book.lot("brazil")?.name,
      book.lot("gone"),
    ]).toEqual(["Ethiopia Guji Hambela", null, "Brazil", null]);
  });
});
