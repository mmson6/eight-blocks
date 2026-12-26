import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import {
  costOf,
  leftWith,
  looksLikeMoving,
  newest,
  payeeKey,
  payeeName,
  regularOf,
  sortOut,
  sortPayments,
  speaksFrom,
  speaksUntil,
} from "./connected";
import type { FileOrder } from "./sales-file";

const day = plainDate;
const TODAY = day("2027-04-15");
const COFFEES = [
  { id: "guji", name: "Ethiopia Guji Hambela", sizes: [{ grams: 340, price: cents(2200) }] },
  { id: "house", name: "House Espresso", sizes: [{ grams: 340, price: cents(1800) }] },
];
const order = (id: string, on: string, ...names: string[]): FileOrder => ({
  id,
  on: day(on),
  minutes: 600,
  email: null,
  person: null,
  mayWrite: false,
  mailed: true,
  freePostage: false,
  lines: names.map((name) => ({ name, grams: 340, category: "", quantity: 1, cents: cents(2000) })),
});

describe("from when on a connection counts", () => {
  it("begins with the first whole week that the other side still shows", () => {
    // Sixty days before April 15 is February 14, a Sunday. That week has begun, so the next one is the first.
    expect(speaksFrom(TODAY, null)).toBe("2027-02-15");
    expect(speaksFrom(day("2027-04-17"), null)).toBe("2027-02-22");
  });
  it("leaves the days alone that a file has told", () => {
    expect(speaksFrom(TODAY, day("2027-04-11"))).toBe("2027-04-12");
    expect(speaksFrom(TODAY, day("2027-04-18"))).toBe(TODAY);
    // An old file is far enough away.
    expect(speaksFrom(TODAY, day("2026-10-01"))).toBe("2027-02-15");
  });
  it("speaks for every day until yesterday, or until something waits for a word", () => {
    const from = day("2027-04-12");
    expect(speaksUntil(TODAY, from, null)).toBe("2027-04-14");
    expect(speaksUntil(TODAY, from, day("2027-04-14"))).toBe("2027-04-13");
    expect(speaksUntil(TODAY, from, TODAY)).toBe("2027-04-14");
    expect(speaksUntil(TODAY, from, from)).toBeNull();
    expect(speaksUntil(from, from, null)).toBeNull();
  });
});

describe("orders from a connection", () => {
  it("wait as a whole when one of their names says nothing to us", () => {
    const orders = [
      order("#1", "2027-04-12", "Guji Hambela, 12 oz"),
      order("#2", "2027-04-13", "House Espresso, 12 oz", "Barista Mystery Box"),
      order("#3", "2027-04-14", "Barista mystery  box"),
    ];
    const first = sortOut(orders, COFFEES, {});
    expect(first.ready.map((o) => o.id)).toEqual(["#1"]);
    expect(first.waits.map((o) => o.id)).toEqual(["#2", "#3"]);
    expect(first.open.map((n) => [n.key, n.times])).toEqual([["barista mystery box", 2]]);
    const then = sortOut(orders, COFFEES, { "barista mystery box": { as: "goods" } });
    expect(then.ready).toHaveLength(3);
    expect(then.open).toEqual([]);
    expect(then.means.get("guji hambela, 12 oz")).toEqual({ as: "coffee", coffeeId: "guji", grams: 340 });
  });
  it("are kept as the other side told them last", () => {
    const before = [order("#1", "2027-04-12", "a"), order("#2", "2027-04-13", "b")];
    const after = newest(before, [order("#2", "2027-04-13", "b", "c"), order("#0", "2027-04-11", "d")]);
    expect(after.map((o) => [o.id, o.lines.length])).toEqual([
      ["#0", 1],
      ["#1", 1],
      ["#2", 2],
    ]);
  });
});

describe("a payment of the bank", () => {
  it("has the same key each time, whatever stands around the name", () => {
    expect(payeeKey("ACH DEBIT ROYAL COFFEE INC 041227 000931")).toBe("royal coffee");
    expect(payeeKey("ROYAL COFFEE INC ACH DEBIT 051327 001022")).toBe("royal coffee");
    expect(payeeKey("POS PURCHASE 0412 USPS PO 1645390 CHICAGO IL")).toBe("usps po chicago");
    expect(payeeKey("CHECK 1042")).toBe("");
  });
  it("is written like a name", () => {
    expect(payeeName("ACH DEBIT ROYAL COFFEE INC 041227 000931")).toBe("Royal Coffee");
    expect(payeeName("BANK OF CHICAGO LOAN 22")).toBe("Bank of Chicago");
    expect(payeeName("CHECK 1042")).toBe("CHECK 1042");
  });
  it("belongs to a cost of the same amount that was typed around that day, and to one only", () => {
    const costs = [
      { id: "a", paidOn: day("2027-04-01"), amount: cents(124_000) },
      { id: "b", paidOn: day("2027-04-10"), amount: cents(124_000) },
      { id: "c", paidOn: day("2027-04-12"), amount: cents(9_900) },
    ];
    const paid = { on: day("2027-04-12"), amount: cents(124_000) };
    expect(costOf(paid, costs, new Set())?.id).toBe("b");
    expect(costOf(paid, costs, new Set(["b"]))).toBeNull();
    expect(costOf({ on: day("2027-04-07"), amount: cents(124_000) }, costs, new Set())?.id).toBe("b");
    expect(costOf({ on: day("2027-04-12"), amount: cents(9_901) }, costs, new Set())).toBeNull();
  });
  it("is the rent that was due these days", () => {
    const rent = {
      id: "rent",
      name: "Milwaukee Ave LLC",
      category: "rent" as const,
      amount: cents(310_000),
      nextOn: day("2027-05-01"),
    };
    const power = {
      id: "power",
      name: "ComEd",
      category: "power_gas" as const,
      amount: cents(41_000),
      nextOn: day("2027-05-03"),
    };
    const on = day("2027-05-02");
    const of = (amount: number, description: string, day_ = on) =>
      regularOf({ on: day_, amount: cents(amount), description }, [rent, power])?.id ?? null;
    expect(of(310_000, "CHECK 1042")).toBe("rent");
    expect(of(41_600, "COMED ONLINE PMT")).toBe("power");
    // Another amount without a name says too little.
    expect(of(41_600, "CHECK 1043")).toBeNull();
    expect(of(60_000, "COMED ONLINE PMT")).toBeNull();
    expect(of(310_000, "CHECK 1042", day("2027-05-12"))).toBeNull();
  });
  it("counts only money that left", () => {
    expect(leftWith(-1000)).toBe(1000);
    expect(leftWith(1000)).toBeNull();
    expect(leftWith(0)).toBeNull();
  });
});

describe("the bank tells us the same thing twice", () => {
  const day = plainDate("2027-04-12");
  const pay = (id: string, amount: number, description = "ROYAL COFFEE INC") => ({
    id,
    on: day,
    amount: cents(amount),
    description,
  });
  const here = [
    { ...pay("a", 45_00), is: "row-1" },
    { ...pay("b", 12_50, "ACE HARDWARE"), is: "row-2" },
  ];

  it("a payment that is here stays as it is", () => {
    expect(sortPayments(here, [pay("a", 45_00), pay("b", 12_50, "ACE HARDWARE")])).toEqual({
      fresh: [],
      renamed: [],
    });
  });
  it("after a new sign-in the same payment has another name, and is still the same", () => {
    expect(sortPayments(here, [pay("x", 45_00), pay("y", 12_50, "ACE HARDWARE"), pay("z", 9_00)])).toEqual({
      fresh: [pay("z", 9_00)],
      renamed: [
        { is: "row-1", id: "x" },
        { is: "row-2", id: "y" },
      ],
    });
  });
  it("two that look the same on one day are two", () => {
    expect(sortPayments(here, [pay("a", 45_00), pay("c", 45_00)]).fresh).toEqual([pay("c", 45_00)]);
    expect(sortPayments(here, [pay("x", 45_00), pay("c", 45_00)])).toEqual({
      fresh: [pay("c", 45_00)],
      renamed: [{ is: "row-1", id: "x" }],
    });
  });
});

describe("money that only moves", () => {
  it("knows the bill of a card and a transfer to the savings", () => {
    for (const text of [
      "CHASE CREDIT CRD AUTOPAY 0412",
      "AMEX EPAYMENT ACH PMT",
      "Online Transfer to SAV ...4412",
      "CAPITAL ONE CRCARDPMT",
    ])
      expect(looksLikeMoving(text), text).toBe(true);
  });
  it("and does not take a purchase for one", () => {
    for (const text of [
      "ROYAL COFFEE INC ACH DEBIT",
      "SQUARE INC PAYROLL",
      "COMED UTIL_BIL",
      "CARD PURCHASE ULINE",
    ])
      expect(looksLikeMoving(text), text).toBe(false);
  });
});
