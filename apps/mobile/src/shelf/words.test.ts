import type { ShelfBag } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import {
  ageLine,
  ageOf,
  ageSentence,
  barOf,
  calmLine,
  centsPerCup,
  daysLeft,
  type Next,
  nextRoastLine,
  orderBy,
  runsOutTitle,
  shortWords,
} from "./words";

const guji: ShelfBag = {
  id: "g",
  name: "Ethiopia Guji Hambela",
  roaster: "Blue Door Roasters",
  look: { color: "peach", bag: null },
  page: null,
  coffee: null,
  order: null,
  last: { variantId: "v", size: "12 oz", grind: "drip", quantity: 1, get: "pickup", cents: 2200 },
  grams: 340,
  state: "open",
  roastedOn: "2027-04-20",
  daysOld: 7,
  best: { from: "2027-04-27", until: "2027-05-18" },
  cups: 16,
  full: 18,
  runsOutOn: "2027-05-09",
  again: null,
  note: null,
  brew: null,
  recipes: [],
};
const older = (daysOld: number): { bag: ShelfBag; today: string } => ({
  bag: { ...guji, daysOld },
  today: new Date(Date.parse("2027-04-20") + daysOld * 86_400_000).toISOString().slice(0, 10),
});

describe("a bag on the shelf", () => {
  it.each([
    [1, "rests", "day old, best from Tue, Apr 27"],
    [7, "best_from_today", "days old, best from today"],
    [11, "best", "days old, at its best"],
    [28, "best", "days old, at its best"],
    [35, "past", "days old, past its best"],
  ] as const)("after %i days %s", (n, age, line) => {
    const { bag, today } = older(n);
    expect([ageOf(bag, today), ageLine(bag, today)]).toEqual([age, line]);
  });
  it("says it as a sentence on its own page, and rests in the freezer", () => {
    expect(ageSentence(guji, "2027-04-27")).toBe("days old. Best from today");
    expect(ageLine({ ...guji, state: "frozen" }, "2027-06-01")).toBe("days old, in the freezer");
  });
  it.each([
    [{}, "2027-04-27", "About 16 cups left"],
    [{}, "2027-04-25", "Resting, best from Tue, Apr 27"],
    [{}, "2027-05-06", "About 3 days left"],
    [{ cups: 2 }, "2027-05-08", "About 1 day left"],
    [{ cups: 1 }, "2027-05-09", "The last cups"],
    [{ cups: 3, runsOutOn: null }, "2027-05-25", "Use it for cold brew"],
    [{ cups: 0, runsOutOn: null }, "2027-05-10", "Should be empty by now"],
    [{ state: "frozen", cups: 18, runsOutOn: null }, "2027-05-10", "About 18 cups frozen"],
  ] as const)("in a list %j on %s: %s", (is, today, words) => {
    expect(shortWords({ ...guji, ...is }, today)).toBe(words);
  });
  it("stands on its bar where it is today", () => {
    expect(barOf(guji, "2027-04-27")).toEqual({ rest: 7, best: 21, fade: 14, at: 7 });
    // Two weeks in the freezer do not count.
    const thawed = { daysOld: 2, best: { from: "2027-05-11", until: "2027-06-01" } };
    expect(barOf(thawed, "2027-05-06")).toEqual({ rest: 7, best: 21, fade: 14, at: 2 });
  });
  it("costs so much a cup", () => {
    expect(centsPerCup(guji)).toBe(122);
    expect(centsPerCup({ ...guji, last: null })).toBeNull();
  });
});

const next: Next = {
  bag: "p",
  name: "Colombia Pink Bourbon",
  on: "2027-04-18",
  hurry: true,
  same: true,
  coffee: {
    id: "c",
    slug: "colombia-pink-bourbon",
    name: "Colombia Pink Bourbon",
    shop: { id: "s", slug: "cedar-and-sons", name: "Cedar & Sons Coffee", neighborhood: null },
    taste: "fruity_bright",
    decaf: false,
    notes: [],
    photo: null,
    look: { color: "raspberry", bag: null },
    priceCents: 2100,
    miles: null,
    ready: null,
    roast: null,
  },
  timeZone: "America/Chicago",
  get: "shipping",
  roast: { on: "2027-04-16", orderBy: "2027-04-15T23:00:00.000Z" },
  comesOn: "2027-04-19",
  openUntil: null,
};

describe("the last coffee at home", () => {
  const today = "2027-04-15";
  it("says what to order until when", () => {
    expect(runsOutTitle(next, today)).toBe("Your Pink Bourbon runs out Sunday.");
    expect(daysLeft(next, today)).toBe("About 3 days left");
    expect(nextRoastLine(next, today)).toBe("Cedar & Sons roasts it tomorrow. Yours by Monday.");
    expect(orderBy(next, today)).toBe("Order by 6:00 pm today.");
  });
  it("names another coffee, or a bag that is ready", () => {
    const other = { ...next, same: false };
    expect(nextRoastLine(other, today)).toBe("Cedar & Sons roasts Pink Bourbon tomorrow. Yours by Monday.");
    const ready = { ...next, roast: null, openUntil: "2027-04-15T20:00:00.000Z" };
    expect(nextRoastLine(ready, today)).toBe(
      "Cedar & Sons has a fresh bag ready. It is there until 3:00 pm.",
    );
    expect(orderBy(ready, today)).toBe("A fresh bag is ready.");
  });
  it("is calm while there is enough", () => {
    const calm = {
      ...next,
      hurry: false,
      name: "Ethiopia Guji Hambela",
      on: "2027-05-13",
      coffee: { ...next.coffee, shop: { ...next.coffee.shop, name: "Blue Door Roasters" } },
      roast: { on: "2027-05-11", orderBy: "2027-05-10T23:00:00.000Z" },
    };
    expect(calmLine(calm, "2027-05-09")).toEqual({
      text: "Your Guji Hambela lasts until about Thursday. Blue Door roasts it on Tuesday, so order by tomorrow evening and you will not run out.",
      canOrder: true,
    });
    // On the last day, a week before, and for an hour that is no evening, it says the hour.
    const on = (today: string, orderBy = "2027-05-10T23:00:00.000Z") =>
      calmLine({ ...calm, roast: { on: "2027-05-11", orderBy } }, today).text.split(", so ")[1];
    expect(on("2027-05-10")).toBe("order by 6:00 pm today and you will not run out.");
    expect(on("2027-05-03")).toBe("order by Mon, May 10, 6:00 pm and you will not run out.");
    expect(on("2027-05-08", "2027-05-10T17:00:00.000Z")).toBe(
      "order by Mon, 12:00 pm and you will not run out.",
    );
    // Nobody plans coffee three weeks ahead.
    expect(calmLine(calm, "2027-04-20")).toEqual({
      text: "Your Guji Hambela lasts until about Thu, May 13.",
      canOrder: false,
    });
  });
});
