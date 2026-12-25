import { describe, expect, it } from "vitest";
import { cents, shareOut } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import { amountOf, type Sheet, whenOf } from "../shared/sheet";
import { guessRoastColumns, readRoasts } from "./roast-file";
import { guessSalesColumns, guessSource, meansOf, namesOf, readSales } from "./sales-file";

const ZONE = "America/Chicago";
const sheet = (text: string): Sheet => {
  const [columns = [], ...rows] = text
    .trim()
    .split("\n")
    .map((l) => l.split(";").map((c) => c.trim()));
  return { columns, rows };
};
const read = (s: Sheet, sentOn = "2027-04-12") =>
  readSales(s, guessSalesColumns(s.columns), { timeZone: ZONE, sentOn: plainDate(sentOn) });

const COFFEES = [
  {
    id: "house",
    name: "House Espresso",
    sizes: [
      { grams: 340, price: cents(1800) },
      { grams: 907, price: cents(4200) },
    ],
  },
  { id: "guji", name: "Ethiopia Guji Hambela", sizes: [{ grams: 340, price: cents(2200) }] },
  { id: "decaf", name: "Decaf Peru Cajamarca", sizes: [{ grams: 340, price: cents(1900) }] },
];

describe("a file from Shopify", () => {
  const file = sheet(`
    Name;Email;Financial Status;Paid at;Accepts Marketing;Subtotal;Shipping;Taxes;Total;Shipping Method;Created at;Lineitem quantity;Lineitem name;Lineitem price;Billing Name;Cancelled at;Refunded Amount
    #2291;Dana@example.com;paid;2027-04-10 09:14:22 -0500;yes;44.00;0.00;0.99;44.99;USPS Priority;2027-04-10 09:14:20 -0500;2;Guji Hambela - 12 oz;22.00;Dana Kim;;0.00
    #2292;leo@example.com;paid;2027-04-10 23:59:22 -0500;no;54.00;5.00;1;60;Local pickup;2027-04-10 23:59:20 -0500;1;House Espresso - 2 lb;42.00;Leo Park;;0.00
    #2292;leo@example.com;;;;;;;;;2027-04-10 23:59:20 -0500;1;Blue Door Mug;18.00;;;
    #2293;x@example.com;voided;;no;22.00;5;1;28;USPS;2027-04-11 09:00:00 -0500;1;Guji Hambela - 12 oz;22.00;X;2027-04-11 10:00:00 -0500;
    #2294;y@example.com;refunded;;no;22.00;5;1;28;USPS;2027-04-11 09:00:00 -0500;1;Guji Hambela - 12 oz;22.00;Y;;28.00
  `);
  const sales = read(file);

  it("knows the store by its columns", () => {
    expect(guessSource(file.columns)).toBe("shopify");
    expect(guessSource(sheet("Order ID;Email;Lineitem name\n1;a;b").columns)).toBe("squarespace");
    expect(guessSource(sheet("Date;Item;Price Point Name;Net Sales\n1;a;b;1").columns)).toBe("square");
    expect(guessSource(sheet("day;coffee\n1;a").columns)).toBe("csv");
  });

  it("reads each order once, without tax and shipping", () => {
    expect(sales.orders.map((o) => [o.id, o.on, o.lines.reduce((n, l) => n + l.cents, 0)])).toEqual([
      ["#2291", "2027-04-10", 4400],
      ["#2292", "2027-04-10", 5400],
      ["#2294", "2027-04-11", 0],
    ]);
    expect(sales.orders[0]?.lines[0]).toMatchObject({ quantity: 2, grams: 340 });
    expect(sales.skipped).toBe(1);
  });

  it("takes a discount off every line, by its price", () => {
    // $42 and $18 were listed, $54 was paid.
    expect(sales.orders[1]?.lines.map((l) => l.cents)).toEqual([3780, 1620]);
  });

  it("keeps the bags of an order that was refunded: the beans are gone", () => {
    expect(sales.orders[2]?.lines[0]).toMatchObject({ quantity: 1, cents: 0 });
  });

  it("knows what was mailed, for free, and who may be written to", () => {
    expect(sales.orders.map((o) => [o.mailed, o.freePostage, o.mayWrite])).toEqual([
      [true, true, true],
      [false, false, false],
      [true, false, false],
    ]);
    expect(sales.orders[0]).toMatchObject({ email: "dana@example.com", person: "Dana Kim", minutes: 554 });
  });

  it("speaks for whole weeks, but never for a day that is not over", () => {
    expect([sales.from, sales.until]).toEqual(["2027-04-05", "2027-04-11"]);
    expect(read(file, "2027-04-11")).toMatchObject({ until: "2027-04-11" });
    expect(read(file, "2027-04-20")).toMatchObject({ until: "2027-04-11" });
  });
});

describe("a file from a register", () => {
  it("reads net sales, returns and drinks", () => {
    const file = sheet(`
      Date;Time;Category;Item;Qty;Price Point Name;Gross Sales;Discounts;Net Sales;Tax;Transaction ID;Event Type
      04/10/27;9:14:22;Beans;House Espresso;1;12 oz;$18.00;($1.80);$16.20;$0.36;T1;Payment
      04/10/27;9:14:22;Drinks;Oat latte;2;Regular;$11.00;$0.00;$11.00;$1.18;T1;Payment
      04/10/27;3:05:00 PM;Beans;House Espresso;-1;12 oz;($18.00);$0;($18.00);($0.40);T1;Refund
      04/10/27;3:09:00 PM;;Gift Card;1;Regular;$50.00;$0;$50.00;$0;T2;Payment
    `);
    const sales = read(file);
    expect(
      sales.orders.map((o) => [o.id, o.minutes, o.lines.map((l) => [l.name, l.quantity, l.cents])]),
    ).toEqual([
      [
        "T1",
        554,
        [
          ["House Espresso, 12 oz", 1, 1620],
          ["Oat latte", 2, 1100],
        ],
      ],
      ["T1 refund", 905, [["House Espresso, 12 oz", -1, -1800]]],
    ]);
    const { known, open } = namesOf(sales, COFFEES, {});
    expect(known.get("oat latte")).toEqual({ as: "drinks_and_food" });
    expect(known.get("house espresso, 12 oz")).toEqual({ as: "coffee", coffeeId: "house", grams: 340 });
    expect(open).toEqual([]);
  });

  it("makes a number of its own when a sale has none, and the same one next time", () => {
    const file = sheet(
      "Date;Item;Quantity;Price\n4/6/2027;House Espresso;1;18\n4/6/2027;House Espresso;1;18",
    );
    const ids = read(file).orders.map((o) => o.id);
    expect(new Set(ids).size).toBe(2);
    expect(read(file).orders.map((o) => o.id)).toEqual(ids);
  });

  it("says which days it cannot read", () => {
    const sales = read(sheet("Date;Item;Quantity;Price\nTuesday;House Espresso;1;18"));
    expect(sales).toMatchObject({ orders: [], unread: ["Tuesday"], from: null, until: null });
  });
});

describe("names in a file", () => {
  const means = (name: string, grams: number | null = null, category = "") =>
    meansOf({ name, grams, category }, COFFEES);

  it("finds a coffee by its name, whole or in part", () => {
    expect(means("Guji Hambela, 12 oz", 340)).toEqual({ as: "coffee", coffeeId: "guji", grams: 340 });
    expect(means("Whole bean coffee: House Espresso (2lb)", 907)).toMatchObject({
      coffeeId: "house",
      grams: 907,
    });
    expect(means("Decaf")).toMatchObject({ coffeeId: "decaf", grams: 340 });
  });
  it("knows a mug from a coffee, and asks about the rest", () => {
    expect(means("Blue Door Mug")).toEqual({ as: "goods" });
    expect(means("Spring blend 12oz", 340)).toBeNull();
    expect(means("Subscription")).toBeNull();
  });
  it("does what the owner said before", () => {
    const sales = read(
      sheet("Date;Item;Quantity;Price\n4/6/2027;Spring blend 12oz;3;20\n4/7/2027;Spring blend 12oz;1;20"),
    );
    expect(namesOf(sales, COFFEES, {}).open).toMatchObject([
      { key: "spring blend 12oz", times: 4, cents: 8000 },
    ]);
    const said = { "spring blend 12oz": { as: "coffee", coffeeId: "house", grams: 340 } } as const;
    expect(namesOf(sales, COFFEES, said).open).toEqual([]);
    // That coffee is gone from the shelf: ask again.
    expect(namesOf(sales, COFFEES.slice(1), said).open).toHaveLength(1);
  });
});

describe("a file from a roasting program", () => {
  it("reads two weights in whatever unit", () => {
    const file = sheet(`
      Batch;Date;Time;Beans;Weight in (kg);Weight out (kg);Notes
      A-12;2027-04-13;09:45;Guji Hambela;6.44;5.6;Cold drum
      A-13;2027-04-13;10:20;House;10;11;
      A-12;2027-04-13;09:45;Guji Hambela;6.44;5.6;Cold drum
    `);
    const { batches, skipped } = readRoasts(file, guessRoastColumns(file.columns), ZONE);
    expect(batches).toEqual([
      {
        id: "A-12",
        on: "2027-04-13",
        minutes: 585,
        coffee: "Guji Hambela",
        greenLb: 14.2,
        roastedLb: 12.35,
        note: "Cold drum",
      },
    ]);
    expect(skipped).toBe(2);
  });
  it("takes the unit from the cell or from its own column", () => {
    const own = sheet("date;coffee;start weight;end weight;unit\n4/13/2027;House;14200;12400;g");
    expect(readRoasts(own, guessRoastColumns(own.columns), ZONE).batches[0]).toMatchObject({
      greenLb: 31.31,
    });
    const inCell = sheet("date;coffee;green weight;roasted weight\n4/13/2027;House;23.4 lb;19.1 lb");
    expect(readRoasts(inCell, guessRoastColumns(inCell.columns), ZONE).batches[0]).toMatchObject({
      greenLb: 23.4,
      roastedLb: 19.1,
    });
  });
});

describe("days and amounts in a cell", () => {
  it("reads the ways people write a day", () => {
    const day = (text: string, time = "") => whenOf(text, time, ZONE);
    expect(day("2027-04-10")).toEqual({ on: "2027-04-10", minutes: null });
    expect(day("4/9/27", "1:05 PM")).toEqual({ on: "2027-04-09", minutes: 785 });
    expect(day("Apr 10, 2027 12:30 am")).toEqual({ on: "2027-04-10", minutes: 30 });
    expect(day("Saturday, April 10, 2027")).toEqual({ on: "2027-04-10", minutes: null });
    // Four in the morning in London is still the evening before in Chicago.
    expect(day("2027-04-11T04:00:00Z")).toEqual({ on: "2027-04-10", minutes: 1380 });
    expect(day("46487.5")).toEqual({ on: "2027-04-10", minutes: 720 });
    expect([day("13/13/2027"), day("2027-02-30"), day("soon"), day("")]).toEqual([null, null, null, null]);
  });
  it("reads an amount, also below zero", () => {
    expect(["$1,234.50", "-5", "(5.00)", "−$3.10", ".5", "", "free"].map(amountOf)).toEqual([
      123450,
      -500,
      -500,
      -310,
      50,
      null,
      null,
    ]);
  });
  it("shares out cents without losing one", () => {
    expect(shareOut(cents(100), [1, 1, 1])).toEqual([34, 33, 33]);
    expect(shareOut(cents(5400), [4200, 1800])).toEqual([3780, 1620]);
    expect(shareOut(cents(10), [0, 0])).toEqual([10, 0]);
    expect(shareOut(cents(10), [])).toEqual([]);
  });
});
