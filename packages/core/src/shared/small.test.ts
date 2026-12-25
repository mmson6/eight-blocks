import { describe, expect, it } from "vitest";
import { grouped } from "./grouped";
import { cents, formatUsd, shareOut } from "./money";
import { periodAfter, periodBefore, periodOf } from "./period";
import { plainDate } from "./plain-date";
import { ChangedMeanwhile, NotFound, Refused } from "./refused";

describe("small things that everything else stands on", () => {
  it("rows in groups, in the order in which each began", () => {
    const rows = [
      { shop: "b", n: 1 },
      { shop: "a", n: 2 },
      { shop: "b", n: 3 },
    ];
    expect([...grouped(rows, (r) => r.shop)]).toEqual([
      ["b", [rows[0], rows[2]]],
      ["a", [rows[1]]],
    ]);
    expect(grouped([], String).size).toBe(0);
  });

  it("a no has a code, and what a page needs to go on", () => {
    const no = new Refused("sold_out", { left: 2 });
    expect([no.code, no.details, no.name, no.message]).toEqual([
      "sold_out",
      { left: 2 },
      "Refused",
      "sold_out",
    ]);
    const gone = new NotFound("order");
    expect([gone.code, gone.message, gone instanceof Refused]).toEqual(["not_found", "No such order", true]);
    const cause = new Error("40001");
    const both = new ChangedMeanwhile("The order", { cause });
    expect([both.code, both.message, both.cause]).toEqual([
      "changed_meanwhile",
      "The order has changed meanwhile",
      cause,
    ]);
  });

  it("an amount shared out by weight, to the cent", () => {
    expect(shareOut(cents(100), [1, 1, 1])).toEqual([34, 33, 33]);
    expect(shareOut(cents(1000), [2, 1])).toEqual([667, 333]);
    expect(shareOut(cents(5), [0, 0])).toEqual([5, 0]);
    expect(shareOut(cents(5), [])).toEqual([]);
    expect(formatUsd(cents(-1505))).toBe("-$15.05");
  });

  it("the month, quarter and year of a day, the one before and the one after", () => {
    const day = plainDate("2027-02-14");
    expect(periodOf("month", day)).toEqual({ from: "2027-02-01", until: "2027-02-28" });
    expect(periodOf("quarter", day)).toEqual({ from: "2027-01-01", until: "2027-03-31" });
    expect(periodOf("year", day)).toEqual({ from: "2027-01-01", until: "2027-12-31" });
    const quarter = periodOf("quarter", day);
    expect(periodBefore("quarter", quarter)).toEqual({ from: "2026-10-01", until: "2026-12-31" });
    expect(periodAfter("quarter", quarter)).toEqual({ from: "2027-04-01", until: "2027-06-30" });
  });
});
