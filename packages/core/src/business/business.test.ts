import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, daysBetween, nextWorkday, plainDate, weekday } from "../shared/plain-date";
import { type BagInput, greenLbFor, leftPerBag } from "./bag";
import { cashPlan } from "./cash";
import { forecast } from "./forecast";
import { greenPlan, greenPriceNow } from "./green";
import {
  bagsToBreakEven,
  keptFor,
  type PeriodInput,
  priceChange,
  type RegularCost,
  shopCostsFor,
} from "./kept";
import { batchesAfter, batchesFor, isUnusual, lossOf, usualLoss } from "./roast-loss";
import {
  putAside,
  type SalesTaxRules,
  salesTaxDueOn,
  salesTaxSheet,
  usualFiling,
  type WholesaleBuyer,
  whoFiles,
  wholesaleForTax,
} from "./tax";

const day = plainDate;
const THURSDAY = day("2027-04-15");

describe("calendar days", () => {
  it("knows the example day is a Thursday, and counts across a change of the clocks", () => {
    expect(weekday(THURSDAY)).toBe(4);
    expect(addDays(day("2027-03-13"), 2)).toBe("2027-03-15");
    expect(daysBetween(day("2027-03-01"), day("2027-04-01"))).toBe(31);
  });
  it("refuses days that do not exist", () => {
    expect(() => plainDate("2027-02-30")).toThrow(/Not a calendar day/);
    expect(() => plainDate("4/15/2027")).toThrow(/Not a calendar day/);
  });
  it("moves a due date off weekends and holidays", () => {
    expect(nextWorkday(day("2027-06-20"))).toBe("2027-06-21"); // a Sunday
    expect(nextWorkday(day("2027-07-04"), [day("2027-07-05")])).toBe("2027-07-06");
  });
});

const guji: BagInput = {
  priceCents: cents(2200),
  grams: 340.194,
  greenCentsPerLb: cents(740),
  lossBps: 1300,
  packagingCents: cents(68),
  cardRateBps: 290,
  cardFixedCents: cents(30),
  commissionBps: 0,
  postageCents: cents(0),
};

describe("what is left from one bag", () => {
  it("adds up to the price, to the cent", () => {
    const r = leftPerBag({ ...guji, commissionBps: 1000, postageCents: cents(55) });
    expect(r.beans + r.packaging + r.card + r.commission + r.postage + r.left).toBe(r.price);
  });
  it("matches the amounts we promise roasteries for a $22 bag", () => {
    // Without beans and bag cost, this is "what you receive": $21.06, $18.86, $16.66.
    const none = { ...guji, greenCentsPerLb: cents(0), packagingCents: cents(0) };
    expect(leftPerBag(none).left).toBe(2106);
    expect(leftPerBag({ ...none, commissionBps: 1000 }).left).toBe(1886);
    expect(leftPerBag({ ...none, commissionBps: 2000 }).left).toBe(1666);
  });
  it("counts the weight lost in the roaster", () => {
    // 12 oz roasted needs 0.862 lb of green at 13% loss, not 0.75 lb.
    expect(greenLbFor(guji.grams, 1300)).toBeCloseTo(0.862, 3);
    expect(leftPerBag(guji).beans).toBe(638);
    expect(leftPerBag({ ...guji, lossBps: 0 }).beans).toBe(555);
  });
  it("shows a loss as a loss", () => {
    const cheap = leftPerBag({ ...guji, priceCents: cents(600) });
    expect(cheap.left).toBeLessThan(0);
    expect(cheap.leftBps).toBeLessThan(0);
  });
  it("refuses a free bag and a roast that loses everything", () => {
    expect(() => leftPerBag({ ...guji, priceCents: cents(0) })).toThrow(/above zero/);
    expect(() => greenLbFor(100, 10_000)).toThrow(/all of its weight/);
  });
});

const costs: RegularCost[] = [
  { name: "Rent", amountCents: cents(195_000), every: "month" },
  { name: "Wages", amountCents: cents(30_400), every: "week" },
  { name: "Insurance", amountCents: cents(177_600), every: "year" },
];

describe("what the owner keeps", () => {
  it("spreads monthly and yearly costs over a week", () => {
    // 1,950 x 12 + 304 x 52.14 + 1,776 = 41,027.43 a year, 7/365 of it
    expect(shopCostsFor(costs, 7)).toBe(78_683);
    expect(shopCostsFor(costs, 365)).toBe(shopCostsFor(costs, 365));
    expect(shopCostsFor([], 7)).toBe(0);
  });
  const zero = cents(0);
  const nothing: PeriodInput = {
    sales: [],
    beans: zero,
    packaging: zero,
    fees: zero,
    postage: zero,
    notSold: zero,
    drinksLeft: zero,
    shopCosts: zero,
    oneOffs: zero,
  };
  const week: PeriodInput = {
    ...nothing,
    sales: [
      { channel: "counter", cents: cents(100_000) },
      { channel: "eightblocks", cents: cents(31_600) },
    ],
    beans: cents(40_000),
    packaging: cents(4_000),
    fees: cents(5_600),
    postage: cents(2_000),
    shopCosts: cents(50_000),
  };
  it("goes from sales to what is kept", () => {
    expect(keptFor(week)).toEqual({ sales: 131_600, afterBags: 80_000, kept: 30_000, keptBps: 2280 });
  });
  it("counts a repair, and coffee that nobody paid for", () => {
    const r = keptFor({ ...week, oneOffs: cents(14_860), notSold: cents(1_250) });
    expect(r.afterBags).toBe(78_750);
    expect(r.kept).toBe(13_890);
  });
  it("lets drinks carry their part of the rent, without calling them coffee sales", () => {
    const r = keptFor({ ...week, drinksLeft: cents(20_000) });
    expect(r.sales).toBe(131_600);
    expect(r.kept).toBe(50_000);
  });
  it("a week without sales is not a division by zero", () => {
    expect(keptFor({ ...nothing, shopCosts: cents(100) })).toEqual({
      sales: 0,
      afterBags: 0,
      kept: -100,
      keptBps: 0,
    });
  });
  it("says how many bags pay for the shop", () => {
    expect(bagsToBreakEven(cents(90_000), cents(1_200))).toBe(75);
    expect(bagsToBreakEven(cents(90_001), cents(1_200))).toBe(76);
    expect(bagsToBreakEven(cents(90_000), cents(0))).toBeNull();
  });
});

describe("changing a price", () => {
  it("says how many bags one can lose", () => {
    // $11.00 left now, $12.00 then: 60 bags now earn what 55 bags will.
    expect(priceChange(cents(1100), cents(1200), 60)).toEqual({ moreEach: 100, bagsNeeded: 55, canLose: 5 });
  });
  it("and how many more are needed after a discount", () => {
    expect(priceChange(cents(1200), cents(900), 60)).toEqual({
      moreEach: -300,
      bagsNeeded: 80,
      canLose: -20,
    });
  });
  it("has no answer when the new price leaves nothing", () => {
    expect(priceChange(cents(1200), cents(-10), 60).bagsNeeded).toBeNull();
  });
  it("a bag that loses money today is not worth keeping a single one", () => {
    expect(priceChange(cents(-100), cents(200), 60)).toEqual({ moreEach: 300, bagsNeeded: 0, canLose: 60 });
  });
});

describe("the forecast", () => {
  it("repeats a steady past", () => {
    const f = forecast({ history: Array(12).fill(50), horizon: 3 });
    expect(f.points.map((p) => p.expected)).toEqual([50, 50, 50]);
    expect(f.missPct).toBe(0);
    // It never claims to be certain.
    expect(f.points[0]?.low).toBeLessThan(50);
    expect(f.points[0]?.high).toBeGreaterThan(50);
  });
  it("leans toward the newest weeks", () => {
    const f = forecast({ history: [40, 40, 40, 40, 60, 60, 60, 60], horizon: 1 });
    expect(f.points[0]?.expected).toBeGreaterThan(50);
    expect(f.points[0]?.expected).toBeLessThan(60);
  });
  it("is less sure about weeks further away", () => {
    const f = forecast({ history: [48, 52, 50, 47, 53, 50, 49, 51], horizon: 6 });
    const width = (i: number) => (f.points[i]?.high ?? 0) - (f.points[i]?.low ?? 0);
    expect(width(5)).toBeGreaterThan(width(0));
  });
  it("takes the season out of the past and puts it into the future", () => {
    // December was double. A plain average would expect too much for January.
    const history = [50, 50, 50, 50, 100, 100, 100, 100];
    const season = [1, 1, 1, 1, 2, 2, 2, 2, 1, 1];
    expect(forecast({ history, season, horizon: 2 }).points.map((p) => p.expected)).toEqual([50, 50]);
  });
  it("adds what the owner knows", () => {
    const f = forecast({ history: Array(8).fill(50), horizon: 2, extra: [0, 25] });
    expect(f.points.map((p) => p.expected)).toEqual([50, 75]);
  });
  it("says nothing with fewer than four weeks", () => {
    expect(() => forecast({ history: [10, 12, 9], horizon: 1 })).toThrow(/at least 4/);
  });
});

describe("green coffee", () => {
  const base = {
    today: THURSDAY,
    onHandLb: 140,
    usePerWeekLb: [35],
    leadDays: 9,
    safetyDays: 7,
    bagLb: 66,
    coverWeeks: 6,
    centsPerLb: cents(435),
  };
  it("says when it runs out and when to order", () => {
    const p = greenPlan(base);
    expect(p.runsOutOn).toBe("2027-05-12"); // four weeks
    expect(p.orderBy).toBe("2027-04-26"); // nine days on the way, seven days spare
    expect(p.state).toBe("soon");
    expect(p.suggestLb).toBe(198); // 210 lb wanted, three bags of 66
    expect(p.suggestCents).toBe(86_130);
  });
  it("warns when even an order today is too late", () => {
    expect(greenPlan({ ...base, onHandLb: 30 }).state).toBe("late");
    expect(greenPlan({ ...base, onHandLb: 60 }).state).toBe("now");
    expect(greenPlan({ ...base, onHandLb: 1000 }).state).toBe("fine");
  });
  it("sees a busy season coming", () => {
    const busy = greenPlan({ ...base, usePerWeekLb: [35, 35, 70, 70] });
    expect(daysBetween(busy.runsOutOn ?? THURSDAY, greenPlan(base).runsOutOn ?? THURSDAY)).toBe(7);
  });
  it("a coffee nobody uses never runs out", () => {
    expect(greenPlan({ ...base, usePerWeekLb: [0] }).runsOutOn).toBeNull();
  });
});

describe("the price of the green in use", () => {
  const bought = (pounds: number, centsPerLb: number, arrivedOn: string) => ({
    pounds,
    centsPerLb: cents(centsPerLb),
    arrivedOn: plainDate(arrivedOn),
  });
  const two = [bought(132, 900, "2027-01-10"), bought(132, 1000, "2027-04-01")];
  it("is what came in first, until that is used up", () => {
    expect(greenPriceNow(two, 200)).toBe(900);
    expect(greenPriceNow(two, 132)).toBe(1000);
    expect(greenPriceNow(two, 20)).toBe(1000);
  });
  it("is the last price when nobody counted, and missing when nothing ever came", () => {
    expect(greenPriceNow(two, null)).toBe(1000);
    expect(greenPriceNow([], 50)).toBeNull();
  });
});

describe("cash", () => {
  it("finds the lowest day, not only the last one", () => {
    const plan = cashPlan(
      { on: THURSDAY, balance: cents(200_000) },
      [
        { on: day("2027-04-16"), cents: cents(28_428), label: "Eight Blocks payout", sure: true },
        { on: day("2027-05-01"), cents: cents(-195_000), label: "Rent", sure: true },
        { on: day("2027-05-04"), cents: cents(120_000), label: "Counter and website", sure: false },
      ],
      day("2027-05-05"),
      cents(50_000),
    );
    expect(plan.lowest).toEqual({ on: "2027-05-01", balance: 33_428 });
    expect(plan.underFloorOn).toBe("2027-05-01");
    expect(plan.end).toBe(153_428);
    expect(plan.days).toHaveLength(21);
  });
  it("takes out today what is due today", () => {
    const rentToday = [{ on: THURSDAY, cents: cents(-90_000), label: "Rent", sure: true }];
    const plan = cashPlan(
      { on: THURSDAY, balance: cents(100_000) },
      rentToday,
      day("2027-04-17"),
      cents(50_000),
    );
    expect(plan.days[0]).toEqual({ on: THURSDAY, balance: 10_000 });
    expect(plan.underFloorOn).toBe(THURSDAY);
  });
  it("refuses a plan that ends before it starts", () => {
    expect(() => cashPlan({ on: THURSDAY, balance: cents(1) }, [], THURSDAY, cents(0))).toThrow(/end after/);
  });
});

const illinois: SalesTaxRules = {
  dueDay: 20,
  monthlyAbove: cents(20_000),
  quarterlyAbove: cents(5_000),
  onTimeDiscountBps: 175,
  onTimeDiscountCap: cents(100_000),
  holidays: [],
};

describe("tax", () => {
  it("is due on the 20th after the period, or the next working day", () => {
    expect(salesTaxDueOn(day("2027-03-31"), illinois)).toBe("2027-04-20");
    expect(salesTaxDueOn(day("2027-05-31"), illinois)).toBe("2027-06-21"); // the 20th is a Sunday
    expect(salesTaxDueOn(day("2027-12-31"), illinois)).toBe("2028-01-20");
    expect(() => salesTaxDueOn(day("2027-04-15"), illinois)).toThrow(/last day of a month/);
  });
  it("knows how often a shop of this size usually files", () => {
    expect(usualFiling(cents(20_001), illinois)).toBe("month");
    expect(usualFiling(cents(11_500), illinois)).toBe("quarter");
    expect(usualFiling(cents(4_999), illinois)).toBe("year");
  });
  const quarter = {
    sold: cents(3_995_800),
    resale: cents(895_700),
    general: cents(0),
    groceryRateBps: 150,
    generalRateBps: 1050,
  };
  it("fills in the state's form: whole dollars, with the tax in the first line and off in the second", () => {
    const sheet = salesTaxSheet(quarter, illinois);
    expect(sheet.tookIn).toBe(4_042_300);
    expect(sheet.comesOff).toBe(942_200);
    expect(sheet.taxed).toBe(3_100_100);
    expect(cents(sheet.tookIn - sheet.comesOff)).toBe(sheet.taxed);
    expect(sheet.groceriesTax).toBe(46_500); // 1.5% of 31,001 is 465.02
    expect(sheet.discount).toBe(800);
    expect(sheet.toPay).toBe(45_700);
  });
  it("taxes a mug and a cappuccino like everything else, not like a bag of beans", () => {
    const sheet = salesTaxSheet({ ...quarter, general: cents(100_000) }, illinois);
    expect(sheet.generalTax).toBe(10_500);
    expect(sheet.groceries).toBe(3_000_100);
    expect(sheet.groceriesTax).toBe(45_000);
    expect(sheet.taxed).toBe(3_100_100);
  });
  const cafes: WholesaleBuyer[] = [
    { name: "Corner Table", sellsItOn: true, bought: null },
    { name: "Oak Table", sellsItOn: true, bought: null },
    { name: "Fullerton Studio", sellsItOn: false, bought: cents(37_200) },
  ];
  it("takes off what cafés sell on, and taxes what an office drinks", () => {
    expect(wholesaleForTax(cents(932_900), cafes)).toEqual({ resale: quarter.resale, taxed: 37_200 });
    // Nobody has typed yet what the office bought.
    const untyped = cafes.map((buyer) => ({ ...buyer, bought: null }));
    expect(wholesaleForTax(cents(932_900), untyped).taxed).toBe(0);
    expect(() => wholesaleForTax(cents(37_100), cafes)).toThrow(/more than all wholesale/);
  });
  it("never gives back more than the state allows", () => {
    const big = salesTaxSheet(
      { ...quarter, sold: cents(1_000_000_000), general: cents(900_000_000) },
      illinois,
    );
    expect(big.discount).toBe(illinois.onTimeDiscountCap);
  });
  it("refuses parts that are larger than the whole", () => {
    expect(() => salesTaxSheet({ ...quarter, resale: cents(5_000_000) }, illinois)).toThrow(/for resale/);
    expect(() => salesTaxSheet({ ...quarter, general: cents(3_500_000) }, illinois)).toThrow(/more than/);
  });
  it("knows who files the tax on orders from Eight Blocks", () => {
    const limit = cents(10_000_000);
    expect(whoFiles(cents(9_999_999), limit)).toBe("roastery");
    expect(whoFiles(limit, limit)).toBe("eightblocks");
  });
  it("puts nothing aside after a bad month", () => {
    expect(putAside(cents(100_000), 2500)).toBe(25_000);
    expect(putAside(cents(-5), 2500)).toBe(0);
  });
});

describe("roast loss", () => {
  const usual = [15.1, 14.8, 15.3, 15.0, 14.9, 15.2].map((loss) => ({ greenLb: 100, roastedLb: 100 - loss }));
  it("measures one batch", () => {
    expect(lossOf({ greenLb: 22, roastedLb: 18.7 })).toBe(1500);
    expect(() => lossOf({ greenLb: 10, roastedLb: 11 })).toThrow(/between zero/);
  });
  it("learns what is usual and notices what is not", () => {
    const range = usualLoss(usual);
    expect(range?.usualBps).toBe(1505);
    if (!range) throw new Error("expected a range");
    expect(isUnusual({ greenLb: 100, roastedLb: 84.6 }, range)).toBe(false);
    expect(isUnusual({ greenLb: 100, roastedLb: 81.6 }, range)).toBe(true);
  });
  it("one burnt batch does not change what is usual", () => {
    const range = usualLoss([...usual, { greenLb: 100, roastedLb: 70 }]);
    expect(range?.usualBps).toBe(1510);
  });
  it("says nothing before six batches", () => {
    expect(usualLoss(usual.slice(0, 5))).toBeNull();
  });
  it("plans equal batches that fit the roaster", () => {
    expect(batchesFor(124, 22)).toEqual({ count: 6, eachLb: 124 / 6, extraLb: 0 });
    expect(batchesFor(22, 22).count).toBe(1);
    expect(batchesFor(0, 22, 8)).toEqual({ count: 0, eachLb: 0, extraLb: 0 });
  });
  it("never plans less than the roaster can roast evenly", () => {
    // Three bags are ordered, 2.6 lb of green. The drum needs 8 lb, so 5.4 lb of green are for the shelf.
    const plan = batchesFor(2.6, 26, 8);
    expect([plan.count, plan.eachLb]).toEqual([1, 8]);
    expect(plan.extraLb).toBeCloseTo(5.4);
    expect(batchesFor(27, 26, 14)).toEqual({ count: 2, eachLb: 14, extraLb: 1 });
  });
  it("divides only what is missing when the amounts change in the middle of a roast", () => {
    const probat = { largestLb: 12, smallestLb: 5 };
    // Two of 12 lb were planned, one is in. Now it is 30 lb, so 18 are missing.
    expect(batchesAfter(30, [12], probat)).toEqual({ count: 3, eachLb: 9, extraLb: 0 });
    // The next one is weighed a little under it, and the last one stays one batch.
    expect(batchesAfter(30, [12, 8.9], probat)).toMatchObject({ count: 3 });
    expect(batchesAfter(30, [12, 5.9], probat)).toMatchObject({ count: 3, eachLb: 12 });
    // Less than before: the rest is less than the drum needs, and what is left over goes on the shelf.
    expect(batchesAfter(14, [12], probat)).toEqual({ count: 2, eachLb: 5, extraLb: 3 });
    // It is all in the roaster already.
    expect(batchesAfter(12.3, [12], probat)).toMatchObject({ count: 1, extraLb: 0 });
    expect(batchesAfter(9, [12], probat)).toMatchObject({ count: 1, extraLb: 3 });
    // One that somebody only ticked off was as large as the plan says.
    expect(batchesAfter(24, [null], probat)).toMatchObject({ count: 2, eachLb: 12 });
  });
});
