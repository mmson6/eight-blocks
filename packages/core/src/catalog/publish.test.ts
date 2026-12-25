import { describe, expect, it } from "vitest";
import { type CoffeeDraft, missingToPublish, warningsFor } from "./publish";

const good: CoffeeDraft = {
  name: "Ethiopia Guji Hambela",
  flavorFamily: "fruity_bright",
  sizes: [{ grams: 340, priceCents: 2200, onSale: true }],
  roastWeekdays: [2],
  readyBags: 0,
  photos: 1,
  flavored: false,
  ingredients: "",
  saysOrganic: false,
  hasOrganicCertificate: false,
  words: "Jasmine, peach, black tea. Smallholders near Buku Abel.",
};

describe("putting a coffee on sale", () => {
  it("a complete coffee is ready", () => {
    expect(missingToPublish(good)).toEqual([]);
    expect(warningsFor(good, [5, 6, 6.5])).toEqual([]);
  });
  it("lists everything that is missing at once, not one after the other", () => {
    expect(
      missingToPublish({ ...good, name: " ", flavorFamily: null, sizes: [], roastWeekdays: [] }),
    ).toEqual(["name", "taste", "price", "roast_day"]);
  });
  it("needs a date: a roast day, or bags that are already roasted", () => {
    expect(missingToPublish({ ...good, roastWeekdays: [] })).toEqual(["roast_day"]);
    expect(missingToPublish({ ...good, roastWeekdays: [], readyBags: 6 })).toEqual([]);
  });
  it("a size that is switched off does not count as a price", () => {
    expect(missingToPublish({ ...good, sizes: [{ grams: 340, priceCents: 2200, onSale: false }] })).toEqual([
      "price",
    ]);
  });
  it("flavored coffee needs its ingredients, organic needs its certificate", () => {
    expect(missingToPublish({ ...good, flavored: true })).toEqual(["ingredients"]);
    expect(missingToPublish({ ...good, saysOrganic: true })).toEqual(["organic_certificate"]);
    expect(missingToPublish({ ...good, saysOrganic: true, hasOrganicCertificate: true })).toEqual([]);
  });
  it("notices $2.20 instead of $22.00", () => {
    const slip = { ...good, sizes: [{ grams: 340, priceCents: 220, onSale: true }] };
    expect(warningsFor(slip, [5, 6, 6.5])).toEqual(["unusual_price"]);
    // With nothing to compare to, it stays quiet.
    expect(warningsFor(slip, [])).toEqual([]);
  });
  it("notices words that lead customers away, but not a coffee with numbers in it", () => {
    for (const words of ["Order at bluedoor.com", "Call (773) 555-0142", "Follow @bluedoorroasters"]) {
      expect(warningsFor({ ...good, words }, [])).toEqual(["leads_elsewhere"]);
    }
    expect(warningsFor({ ...good, words: "Variety 74110, grown at 2,000 to 2,200 m." }, [])).toEqual([]);
  });
});
