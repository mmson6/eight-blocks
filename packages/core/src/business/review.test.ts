import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { addDays, plainDate } from "../shared/plain-date";
import { GUJI, HOUSE, monthly, smallShop, sold, typed, WEEK } from "../testing/small-shop";
import { openBook } from "./book";
import type { Facts } from "./facts";
import { howExact, otherWeeks, paidForShop, usualWeek, whatChanged, whereItWent } from "./review";

const BEFORE = addDays(WEEK, -7);
const at = (monday: string, place: "counter" | "website" = "counter") => ({
  place,
  from: plainDate(monday),
  until: addDays(plainDate(monday), 6),
});
/** What a bag of House leaves: $18, less $4.50 of beans and 70 cents for the bag. */
const beansOf = (bags: number) => Math.round((340 / 453.59237 / 0.8) * 480 * bags);
const leftOf = (bags: number) => bags * 1800 - beansOf(bags) - bags * 70;
const sum = (rows: readonly { readonly dollars: number }[]) => rows.reduce((n, r) => n + r.dollars, 0);

/** Ten bags last week and sixteen this week, a repair, coffee that was given away, and drinks. */
const twoWeeks: Partial<Facts> = {
  sold: [sold("2027-03-31", 10), sold("2027-04-05", 6), sold("2027-04-08", 10)],
  covered: [at(BEFORE), at(WEEK)],
  regular: [monthly("Rent", 36_500)],
  payments: [
    {
      kind: "repairs",
      paidOn: plainDate("2027-04-06"),
      amountCents: cents(12_000),
      isRegular: false,
      lastsYears: null,
    },
  ],
  notSold: [{ on: plainDate("2027-04-07"), coffeeId: "house", pounds: 2 }],
};

describe("why it was more or less than the week before", () => {
  const book = openBook(smallShop(twoWeeks));
  const now = book.week(WEEK);
  const before = book.week(BEFORE);

  it("names the places first, then what the shop itself cost, and adds up", () => {
    const changes = whatChanged(now, before);
    expect(changes[0]).toEqual({
      what: "counter",
      dollars: Math.round((leftOf(16) - leftOf(10)) / 100),
    });
    expect(changes.map((c) => c.what)).toEqual(["counter", "not_sold", "one_offs"]);
    expect(changes[2]?.dollars).toBe(-120);
    expect(sum(changes)).toBe(Math.round(now.kept / 100) - Math.round(before.kept / 100));
  });

  it("is the same with its sign turned, seen from the other side", () => {
    const back = whatChanged(before, now);
    expect(sum(back)).toBe(-sum(whatChanged(now, before)));
    expect(back[0]?.what).toBe("one_offs");
  });

  it("names a place that is new, and one that is gone", () => {
    const moved = openBook(
      smallShop({
        sold: [sold("2027-03-31", 10), sold("2027-04-07", 10, { place: "website" })],
        covered: [at(BEFORE), at(BEFORE, "website"), at(WEEK), at(WEEK, "website")],
      }),
    );
    const left = Math.round(leftOf(10) / 100);
    expect(whatChanged(moved.week(WEEK), moved.week(BEFORE))).toEqual([
      { what: "website", dollars: left },
      { what: "counter", dollars: -left },
    ]);
  });

  it("names drinks and a dearer rent", () => {
    const drinks = { sells: true, costBps: 3000 };
    const cup = (on: string, amount: number) => ({
      on: plainDate(on),
      place: "counter" as const,
      what: "drinks_and_food" as const,
      cents: cents(amount),
    });
    const dearer = openBook(
      smallShop({
        ...twoWeeks,
        payments: [],
        notSold: [],
        drinks,
        other: [cup("2027-03-31", 50_000), cup("2027-04-07", 60_000)],
        regular: [
          monthly("Rent", 36_500, { endsOn: "2027-04-04" }),
          monthly("Rent", 73_000, { startsOn: "2027-04-05" }),
        ],
      }),
    );
    const changes = whatChanged(dearer.week(WEEK), dearer.week(BEFORE));
    expect(changes).toContainEqual({ what: "drinks", dollars: 70 });
    // $12 a day more, for seven days.
    expect(changes).toContainEqual({ what: "shop", dollars: -84 });
  });
});

describe("where the money of a week went", () => {
  it("goes from what came in down to what stayed, and the parts give the total", () => {
    const w = openBook(smallShop(twoWeeks)).week(WEEK);
    const rows = whereItWent(w);
    expect(rows.map((r) => r.what)).toEqual([
      "sales",
      "beans",
      "packaging",
      "fees",
      "postage",
      "not_sold",
      "shop",
      "one_offs",
      "kept",
    ]);
    const [sales, ...rest] = rows;
    const kept = rest.pop();
    expect(sales?.dollars).toBe(288);
    expect((sales?.dollars ?? 0) - sum(rest)).toBe(kept?.dollars);
    // These two stand on other pages too, so they are never moved by a dollar.
    expect(rest.find((r) => r.what === "shop")?.dollars).toBe(84);
    expect(rest.find((r) => r.what === "one_offs")?.dollars).toBe(120);
  });

  it("names drinks when they left something, and leaves out what was nothing", () => {
    const rows = whereItWent(
      openBook(
        smallShop({
          sold: [sold("2027-04-08", 10)],
          covered: [at(WEEK)],
          drinks: { sells: true, costBps: 3000 },
          other: [
            {
              on: plainDate("2027-04-08"),
              place: "counter",
              what: "drinks_and_food",
              cents: cents(50_000),
            },
          ],
        }),
      ).week(WEEK),
    );
    expect(rows.map((r) => r.what)).toEqual([
      "sales",
      "drinks",
      "beans",
      "packaging",
      "fees",
      "postage",
      "shop",
      "kept",
    ]);
    expect(rows[1]?.dollars).toBe(350);
  });
});

describe("the day on which the week had paid for the shop", () => {
  it("is the first one with enough, a repair included", () => {
    const paid = paidForShop(openBook(smallShop(twoWeeks)), WEEK);
    // Rent for a week is $84, and the repair $120.
    expect(paid?.need).toBe(20_400);
    // Six bags on Monday leave $77, ten more on Thursday make it $205.
    expect(paid?.upTo).toHaveLength(7);
    expect(paid?.day).toBe(3);
  });

  it("does not come in a week that was too small, and nobody can say it from one number", () => {
    const small = openBook(
      smallShop({ sold: [sold("2027-04-05", 2)], covered: [at(WEEK)], regular: [monthly("Rent", 36_500)] }),
    );
    expect(paidForShop(small, WEEK)).toMatchObject({ need: 8_400, day: null });
    expect(paidForShop(openBook(smallShop({ typed: [typed(WEEK, 40_000)] })), WEEK)).toBeNull();
  });
});

describe("next to other weeks", () => {
  it("the same week a year ago, the best one, and the average", () => {
    const year = addDays(WEEK, -364);
    const mondays = [year, addDays(WEEK, -14), BEFORE, WEEK];
    const bags = [40, 12, 10, 14];
    const book = openBook(
      smallShop({
        sold: mondays.map((m, i) => sold(m, bags[i] ?? 0)),
        covered: mondays.map((m) => at(m)),
      }),
    );
    const { yearBefore, best, average } = otherWeeks(book, WEEK);
    expect([yearBefore?.from, best?.from]).toEqual([year, year]);
    expect(average).not.toBeNull();
    // The first week has nothing beside it.
    expect(otherWeeks(book, year)).toEqual({ yearBefore: null, best: null, average: null });
  });
});

describe("what is usual here", () => {
  it("is the average of the last complete weeks, with the rent of today", () => {
    const usual = usualWeek(
      openBook(
        smallShop({
          sold: [sold("2027-03-31", 10), sold("2027-04-07", 20)],
          covered: [at(BEFORE), at(WEEK)],
          regular: [
            monthly("Rent", 36_500, { endsOn: "2027-04-04" }),
            monthly("Rent", 73_000, { startsOn: "2027-04-05" }),
          ],
        }),
      ),
    );
    const perBag = Math.round((leftOf(10) + leftOf(20)) / 30);
    expect(usual).toMatchObject({
      weeks: 2,
      sales: 27_000,
      bags: 15,
      leftPerBag: perBag,
      shop: 16_800,
      wholesaleBags: 0,
      wholesaleLeft: 0,
      bagsForShop: Math.ceil(16_800 / perBag),
    });
  });

  it("wholesale helps to carry the shop before a bag at the counter has to", () => {
    const usual = usualWeek(
      openBook(
        smallShop({
          sold: [sold("2027-04-07", 10)],
          covered: [at(WEEK)],
          typed: [typed(WEEK, 40_000, { place: "wholesale" })],
          wholesale: { centsPerLb: cents(900), bagLb: 5, packaging: cents(120) },
          regular: [monthly("Rent", 146_000)],
        }),
      ),
    );
    expect(usual?.wholesaleBags).toBe(9);
    expect(usual?.bags).toBe(10);
    const rest = (usual?.shop ?? 0) - (usual?.wholesaleLeft ?? 0);
    expect(usual?.bagsForShop).toBe(Math.ceil(rest / (usual?.leftPerBag ?? 1)));
  });

  it("is nothing before the first week, and no number of bags pays for a shop when a bag leaves nothing", () => {
    expect(usualWeek(openBook(smallShop()))).toBeNull();
    const cheap = usualWeek(
      openBook(
        smallShop({
          sold: [sold("2027-04-07", 10, { cents: cents(3000) })],
          covered: [at(WEEK)],
          regular: [monthly("Rent", 36_500)],
        }),
      ),
    );
    expect(cheap?.bagsForShop).toBeNull();
  });
});

describe("how exact a week is", () => {
  const exact = (facts: Partial<Facts>, hasBills = true) => {
    const book = openBook(smallShop(facts));
    return howExact(book, book.week(WEEK), { hasBills });
  };
  const known = { sold: [sold("2027-04-07", 100)], covered: [at(WEEK)] };

  it("never says better than 5%, and names every guess that is still in it", () => {
    expect(exact(known)).toEqual({ withinPercent: 5, guesses: [] });
    expect(exact({ ...known, coffees: [{ ...HOUSE, lossFrom: "usual" }, GUJI] })).toEqual({
      withinPercent: 5,
      guesses: ["loss"],
    });
    expect(exact({ ...known, regular: [monthly("Rent", 365_000)] }, false).guesses).toEqual(["shop"]);
    expect(exact({ typed: [typed(WEEK, 180_000)] }).guesses).toEqual(["mix"]);
  });

  it("is wide when little was kept, and stops at 50%", () => {
    // $1,800 of coffee and a rent of $1,260 a week: 5% of the rent are much of what is left.
    const tight = exact({ ...known, regular: [monthly("Rent", 520_000)] }, false);
    expect(tight.withinPercent).toBeGreaterThan(5);
    expect(tight.withinPercent % 5).toBe(0);
    expect(exact({ ...known, regular: [monthly("Rent", 555_000)] }, false).withinPercent).toBe(50);
  });
});
