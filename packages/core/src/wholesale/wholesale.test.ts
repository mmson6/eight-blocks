import { describe, expect, it } from "vitest";
import { certificateNow, certificateUntil } from "../shared/certificate";
import { cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import { askEventBy, bagsForEvent, coffeeForEvent, goodStart } from "./bags";
import { billFees, byNeed, dueOn, invoiceNow, mayRemindAgain, remindNow, whatFits } from "./bill";
import { goesOutOn, wayTo } from "./on-its-way";
import { paysNoTax, wholesaleRate } from "./terms";

const day = plainDate;

describe("how much coffee a business needs", () => {
  it("is one bag every two weeks for twelve people, as on 13.9", () => {
    expect(goodStart(12)).toEqual({ bags: 1, everyWeeks: 2, cups: 120 });
  });
  it.each([
    [1, 1, 4],
    [6, 1, 4],
    [7, 1, 2],
    [13, 2, 2],
    [30, 3, 2],
    [49, 5, 2],
  ])("for %i people is %i bags every %i weeks", (people, bags, everyWeeks) => {
    expect(goodStart(people)).toMatchObject({ bags, everyWeeks });
  });
  it("needs somebody who drinks it", () => {
    expect(() => goodStart(0)).toThrow(RangeError);
    expect(() => goodStart(2.5)).toThrow(RangeError);
  });
  it("is 10 lb for 120 guests, as on 13.13, and one bag for a few", () => {
    expect(bagsForEvent(120)).toBe(2);
    expect(bagsForEvent(121)).toBe(3);
    expect(bagsForEvent(8)).toBe(1);
  });
  it("is asked for a week before the roast", () => {
    expect(askEventBy(day("2027-04-29"))).toBe("2027-04-22");
  });
});

describe("what goes to an event", () => {
  const coffee = (name: string, more: { decaf?: boolean; forEverybody?: boolean } = {}) => ({
    name,
    decaf: more.decaf ?? false,
    forEverybody: more.forEverybody ?? false,
  });
  const guji = coffee("Guji");
  const house = coffee("House", { forEverybody: true });
  const decaf = coffee("Decaf", { decaf: true, forEverybody: true });
  it("is what everybody likes, and one bag of decaf", () => {
    expect(coffeeForEvent(2, [guji, decaf, house])).toEqual([
      { coffee: house, bags: 1 },
      { coffee: decaf, bags: 1 },
    ]);
    expect(coffeeForEvent(4, [guji, decaf, house])[0]).toEqual({ coffee: house, bags: 3 });
  });
  it("is one coffee when one bag is enough, or when there is no decaf", () => {
    expect(coffeeForEvent(1, [guji, decaf, house])).toEqual([{ coffee: house, bags: 1 }]);
    expect(coffeeForEvent(3, [guji])).toEqual([{ coffee: guji, bags: 3 }]);
    expect(coffeeForEvent(3, [decaf])).toEqual([{ coffee: decaf, bags: 3 }]);
    expect(coffeeForEvent(3, [])).toEqual([]);
  });
});

describe("how it gets there", () => {
  const ways = { deliversMiles: 3, ships: true, pickup: true };
  it("is brought by the roaster near by, and comes in a box further away", () => {
    expect(wayTo(ways, 3)).toBe("delivery");
    expect(wayTo(ways, 3.1)).toBe("shipping");
    expect(wayTo(ways, null)).toBe("shipping");
  });
  it("is fetched when nothing else works, and does not get there at all when that is not possible", () => {
    expect(wayTo({ ...ways, ships: false }, 8)).toBe("pickup");
    expect(wayTo({ deliversMiles: 3, ships: false, pickup: false }, 8)).toBeNull();
    expect(wayTo({ deliversMiles: null, ships: false, pickup: true }, 1)).toBe("pickup");
  });
  it("leaves on the day that fits: a van on the next workday, a box on the roast day", () => {
    const thursday = { roastOn: day("2027-04-22"), leavesOn: day("2027-04-22"), pickupOn: day("2027-04-23") };
    expect(goesOutOn("delivery", thursday)).toBe("2027-04-23");
    expect(goesOutOn("shipping", thursday)).toBe("2027-04-22");
    expect(goesOutOn("pickup", thursday)).toBe("2027-04-23");
    const friday = { roastOn: day("2027-04-23"), leavesOn: day("2027-04-23"), pickupOn: day("2027-04-23") };
    expect(goesOutOn("delivery", friday)).toBe("2027-04-26");
  });
});

describe("what we take", () => {
  const rates = { firstBps: 1000, laterBps: 500, firstUntil: day("2028-04-15") };
  it("is nothing for an account that the roaster brought", () => {
    expect(wholesaleRate("roastery", rates, day("2027-05-01"))).toBe(0);
  });
  it("goes down after the first months", () => {
    expect(wholesaleRate("eightblocks", rates, day("2028-04-14"))).toBe(1000);
    expect(wholesaleRate("eightblocks", rates, day("2028-04-15"))).toBe(500);
    expect(wholesaleRate("eightblocks", { ...rates, firstUntil: null }, day("2030-01-01"))).toBe(1000);
  });
});

describe("sales tax", () => {
  const cafe = { sellsItOn: true, certificateFrom: day("2027-01-10") };
  it("is paid by whoever drinks the coffee", () => {
    expect(paysNoTax({ sellsItOn: false, certificateFrom: day("2027-01-10") }, day("2027-04-15"))).toBe(
      false,
    );
  });
  it("is not paid by a café whose certificate lies with the roaster", () => {
    expect(paysNoTax(cafe, day("2027-04-15"))).toBe(true);
    expect(paysNoTax({ ...cafe, certificateFrom: null }, day("2027-04-15"))).toBe(false);
    expect(paysNoTax(cafe, day("2027-01-09"))).toBe(false);
  });
  it("is paid again when the certificate is three years old", () => {
    expect(certificateUntil(day("2027-01-10"))).toBe("2030-01-10");
    expect(paysNoTax(cafe, day("2030-01-09"))).toBe(true);
    expect(paysNoTax(cafe, day("2030-01-10"))).toBe(false);
  });
  it.each([
    ["2027-01-09", "waits", "waits"],
    ["2027-01-10", "counts", "counts"],
    ["2029-12-10", "counts", "counts"],
    // Thirty days before. Whoever has sent a new one has nothing left to do.
    ["2029-12-11", "ends_soon", "counts"],
    ["2030-01-09", "ends_soon", "counts"],
    ["2030-01-10", "ran_out", "waits"],
  ])("a certificate on %s: %s, and with a newer one on its way %s", (on, alone, withNewer) => {
    const from = cafe.certificateFrom;
    expect(certificateNow({ from, hasNewer: false }, day(on)).is).toBe(alone);
    expect(certificateNow({ from, hasNewer: true }, day(on)).is).toBe(withNewer);
  });
  it("waits for a certificate that nobody has", () => {
    expect(certificateNow({ from: null, hasNewer: false }, day("2027-04-15")).is).toBe("waits");
  });
});

describe("a bill", () => {
  const m = (coffee: number, tax: number, fee: number) => ({
    coffee: cents(coffee),
    tax: cents(tax),
    fee: cents(fee),
  });
  it.each([
    ["all of it fits", m(2000, 30, 200), m(6200, 93, 0), m(2000, 30, 200)],
    [
      "it takes the whole bill, to the cent, and the rest waits",
      m(18_600, 279, 1860),
      m(6200, 93, 0),
      m(6200, 93, 620),
    ],
    [
      "nothing is taxed anymore: no more than the bill is worth",
      m(6200, 93, 620),
      m(6200, 0, 0),
      m(6108, 92, 611),
    ],
    ["the bill is worth nothing", m(2000, 30, 200), m(0, 0, 0), null],
    [
      "a taxed one came off already, and no tax is on the bill",
      m(15_500, 232, 0),
      m(3100, -47, 0),
      m(3008, 45, 0),
    ],
  ])("what comes off the next one: %s", (_, credit, room, part) => {
    expect(whatFits(credit, room)).toEqual(part);
  });
  it("stands where somebody needs it: late ones first, and what is paid at the end", () => {
    const bill = (
      name: string,
      status: "open" | "due" | "on_its_way" | "paid",
      due: string,
      paid?: string,
    ) => ({
      name,
      status,
      dueOn: plainDate(due),
      paidAt: paid ? new Date(paid) : null,
    });
    const all = [
      bill("paid long ago", "paid", "2027-03-01", "2027-03-01T12:00:00Z"),
      bill("grows", "open", "2027-05-01"),
      bill("due in May", "due", "2027-05-09"),
      bill("a day late", "due", "2027-04-14"),
      bill("on its way", "on_its_way", "2027-04-10"),
      bill("a week late", "due", "2027-04-08"),
      bill("due today", "due", "2027-04-15"),
      bill("paid last", "paid", "2027-04-01", "2027-04-02T12:00:00Z"),
    ];
    expect(all.sort(byNeed(plainDate("2027-04-15"))).map((b) => b.name)).toEqual([
      "a week late",
      "a day late",
      "on its way",
      "due today",
      "due in May",
      "grows",
      "paid last",
      "paid long ago",
    ]);
  });

  it("is due on the first of the next month, or so many days after the delivery", () => {
    expect(dueOn("here", null, day("2027-04-23"))).toBe("2027-05-01");
    expect(dueOn("month", null, day("2027-12-31"))).toBe("2028-01-01");
    expect(dueOn("delivery", 30, day("2027-03-12"))).toBe("2027-04-11");
    expect(dueOn("delivery", 15, day("2027-04-02"))).toBe("2027-04-17");
  });
  it.each<[string, Partial<Parameters<typeof invoiceNow>[0]>, string, object]>([
    ["is due until the end of its day", {}, "2027-04-11", { is: "due" }],
    ["is late from the day after", {}, "2027-04-15", { is: "late", days: 4, stopsOrders: false }],
    ["stops new orders after two weeks", {}, "2027-04-25", { is: "late", days: 14, stopsOrders: true }],
    ["only if it is ours", { shopId: "blue-door" }, "2027-04-25", { days: 14, stopsOrders: false }],
    [
      "is not late while the money is on its way",
      { status: "on_its_way" },
      "2027-04-15",
      { is: "on_its_way" },
    ],
    ["grows until its month is over", { status: "open" }, "2027-04-15", { is: "grows" }],
    ["has nothing left on it", { status: "void" }, "2027-04-15", { is: "nothing_left" }],
  ])("%s", (_, more, today, now) => {
    const bill = {
      status: "due",
      dueOn: day("2027-04-11"),
      paidAt: null,
      paidWith: null,
      shopId: null,
    } as const;
    expect(invoiceNow({ ...bill, ...more }, day(today))).toMatchObject(now);
  });
  it("is reminded of twice by us, and by the roaster every three days at most", () => {
    expect(remindNow(2, 0)).toBe(false);
    expect(remindNow(3, 0)).toBe(true);
    expect(remindNow(9, 1)).toBe(false);
    expect(remindNow(10, 1)).toBe(true);
    expect(remindNow(40, 2)).toBe(false);
    expect(mayRemindAgain(null, day("2027-04-15"))).toBe(true);
    expect(mayRemindAgain(day("2027-04-13"), day("2027-04-15"))).toBe(false);
    expect(mayRemindAgain(day("2027-04-12"), day("2027-04-15"))).toBe(true);
  });
  const rates = {
    card: { rateBps: 290, fixed: cents(30) },
    bank: { rateBps: 80, most: cents(500) },
  };
  it("costs 0.8% by bank transfer, $5 at most", () => {
    expect(billFees("bank", rates, [cents(6293)])).toEqual([50]);
    expect(billFees("bank", rates, [cents(60_000), cents(40_000)])).toEqual([300, 200]);
    expect(billFees("bank", rates, [cents(600_000), cents(400_000)])).toEqual([300, 200]);
  });
  it("costs what a card costs, shared to the cent", () => {
    const parts = billFees("card", rates, [cents(6293), cents(6192)]);
    expect(parts.reduce((n, p) => n + p, 0)).toBe(Math.round(12_485 * 0.029 + 30));
    expect(billFees("card", rates, [cents(0)])).toEqual([0]);
  });
});
