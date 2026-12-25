import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { type TaxRate, taxRateOn, townsToLookUp } from "./tax-rate";

const row = (
  town: string,
  kind: TaxRate["kind"],
  rateBps: number,
  validFrom: string,
  checked: string,
): TaxRate => ({
  region: "IL",
  town,
  kind,
  rateBps,
  validFrom: plainDate(validFrom),
  checkedOn: plainDate(checked),
});
const rates = [
  row("Chicago", "groceries", 125, "2026-01-01", "2026-12-23"),
  row("Chicago", "groceries", 150, "2026-08-01", "2026-12-23"),
  row("Chicago", "general", 1050, "2026-08-01", "2026-12-23"),
  row("Evanston", "groceries", 250, "2026-08-01", "2027-04-15"),
  row("Naperville", "groceries", 200, "2026-08-01", "2027-04-15"),
];
const il = (town: string) => ({ region: "IL", town });
const day = plainDate;

describe("taxRateOn", () => {
  it("knows that neighbors take different rates on the same bag", () => {
    expect(taxRateOn(rates, il("Chicago"), "groceries", day("2027-04-15"))).toBe(150);
    expect(taxRateOn(rates, il("Evanston"), "groceries", day("2027-04-15"))).toBe(250);
    expect(taxRateOn(rates, il("Naperville"), "groceries", day("2027-04-15"))).toBe(200);
    expect(taxRateOn(rates, il("chicago "), "general", day("2027-04-15"))).toBe(1050);
  });
  it("takes the rate of the day, so an old order keeps its own", () => {
    expect(taxRateOn(rates, il("Chicago"), "groceries", day("2026-07-31"))).toBe(125);
    expect(taxRateOn(rates, il("Chicago"), "groceries", day("2026-08-01"))).toBe(150);
  });
  it("never guesses: no row, no rate", () => {
    expect(taxRateOn(rates, il("Skokie"), "groceries", day("2027-04-15"))).toBeNull();
    expect(taxRateOn(rates, il("Evanston"), "general", day("2027-04-15"))).toBeNull();
    expect(taxRateOn(rates, il("Chicago"), "groceries", day("2025-12-31"))).toBeNull();
    expect(taxRateOn(rates, { region: "WI", town: "Chicago" }, "groceries", day("2027-04-15"))).toBeNull();
  });
});

describe("townsToLookUp", () => {
  const open = [il("Chicago"), il("Evanston"), il("evanston")];
  it("is empty until the next look, each town once", () => {
    expect(townsToLookUp(rates, open, day("2027-05-31"))).toEqual([]);
    expect(townsToLookUp(rates, open, day("2027-06-01"))).toEqual([il("Chicago"), il("Evanston")]);
  });
  it("stays on the list until somebody has looked, also after the new rate has begun", () => {
    const looked = rates.map((r) => (r.town === "Chicago" ? { ...r, checkedOn: day("2027-06-02") } : r));
    expect(townsToLookUp(looked, open, day("2027-07-20"))).toEqual([il("Evanston")]);
    expect(townsToLookUp(looked, open, day("2027-12-01"))).toHaveLength(2);
    expect(townsToLookUp(looked, open, day("2028-01-15"))).toHaveLength(2);
  });
  it("names a town that was never looked up", () => {
    expect(townsToLookUp(rates, [il("Skokie")], day("2027-04-15"))).toEqual([il("Skokie")]);
  });
  it("counts a look on the first day, and a town however somebody wrote it", () => {
    const looked = [row(" chicago ", "groceries", 150, "2026-08-01", "2027-06-01")];
    expect(townsToLookUp(looked, [il("Chicago")], day("2027-06-01"))).toEqual([]);
    expect(townsToLookUp(looked, [il("Chicago "), il("CHICAGO")], day("2027-12-01"))).toHaveLength(1);
    expect(taxRateOn(looked, il("Chicago"), "groceries", day("2027-06-01"))).toBe(150);
  });
  it("takes the newest row, in whatever order they come", () => {
    const [old, now] = rates as [TaxRate, TaxRate];
    for (const rows of [
      [old, now],
      [now, old],
    ]) {
      expect(taxRateOn(rows, il("Chicago"), "groceries", day("2026-07-31"))).toBe(125);
      expect(taxRateOn(rows, il("Chicago"), "groceries", day("2026-08-01"))).toBe(150);
    }
  });
});
