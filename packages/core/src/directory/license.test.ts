import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { type FoodPaper, type FoodPaperKind, licenseOf } from "./license";

const paper = (kind: FoodPaperKind, until: string | null, approved = true): FoodPaper => ({
  kind,
  approved,
  validUntil: until === null ? null : plainDate(until),
});

describe("licenseOf", () => {
  it("wants the license for retail, because everybody who orders here drinks the coffee", () => {
    expect(licenseOf([paper("retail_food", "2029-01-15")])).toEqual({
      approved: true,
      validUntil: "2029-01-15",
      wholesaleOnly: false,
    });
    expect(licenseOf([paper("wholesale_food", "2027-12-31")])).toEqual({
      approved: false,
      validUntil: null,
      wholesaleOnly: true,
    });
    expect(licenseOf([])).toEqual({ approved: false, validUntil: null, wholesaleOnly: false });
    expect(licenseOf([paper("retail_food", "2027-12-31", false)]).approved).toBe(false);
  });

  it("carries the old license 30 days further with the receipt of the renewal, once", () => {
    const old = paper("retail_food", "2027-12-31");
    const receipt = paper("renewal_receipt", "2027-12-31");
    expect(licenseOf([old, receipt]).validUntil).toBe("2028-01-30");
    expect(licenseOf([old, receipt, receipt]).validUntil).toBe("2028-01-30");
    expect(licenseOf([old, { ...receipt, approved: false }]).validUntil).toBe("2027-12-31");
  });

  it("forgets last year's receipt when the new license is here, and a receipt alone is no license", () => {
    const receipt = paper("renewal_receipt", "2027-12-31");
    const newOne = [paper("retail_food", "2027-12-31"), receipt, paper("retail_food", "2028-12-31")];
    expect(licenseOf(newOne).validUntil).toBe("2028-12-31");
    expect(licenseOf([receipt]).approved).toBe(false);
  });
});
