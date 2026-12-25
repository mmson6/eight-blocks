import { describe, expect, it } from "vitest";
import { phoneOf, readListingFile, sameRoastery, websiteOf } from "./listing-file";

describe("a list of roasteries from a file", () => {
  const columns = [
    "area",
    "name",
    "website",
    "street",
    "city",
    "zip",
    "phone",
    "public_contact_email",
    "hours_as_published",
    "note",
  ];
  it("reads the facts, and writes down what somebody should look at", () => {
    const found = readListingFile({
      columns,
      rows: [
        [
          "city",
          "Back Lot Coffee",
          "backlot.example",
          "1 W 18th St",
          "Chicago",
          "60608-1234",
          "773-514-9257",
          "hi@backlot.example; roast@backlot.example",
          "Mon-Wed 7AM-6PM (Sunday not captured)",
          "",
        ],
        ["suburb", "No Facts Roasting", "", "", "", "", "ask", "", "", "The site did not load"],
        ["", "", "", "", "", "", "", "", "", ""],
      ],
    });
    expect(found).toHaveLength(2);
    expect(found?.[0]).toMatchObject({
      website: "https://backlot.example",
      postalCode: "60608",
      phone: "+17735149257",
      email: "hi@backlot.example",
      note: "Hours: Sunday not captured",
    });
    expect(found?.[0]?.hours).toHaveLength(3);
    expect(found?.[1]).toMatchObject({
      website: null,
      phone: null,
      hours: [],
      note: "The site did not load",
    });
  });
  it("refuses a file without names", () => {
    expect(readListingFile({ columns: ["sku", "price"], rows: [["1", "2"]] })).toBeNull();
  });
  it("reads phone numbers and websites however they are written", () => {
    expect(phoneOf("(773) 514 9257")).toBe("+17735149257");
    expect(phoneOf("1-773-514-9257")).toBe("+17735149257");
    expect(phoneOf("514-9257")).toBeNull();
    expect(websiteOf("HTTP://www.Example.com/")).toBe("https://www.example.com");
    expect(websiteOf("on Instagram only")).toBeNull();
  });
  it("knows that two entries are one roastery", () => {
    const web = (name: string, website: string | null = null) => ({ name, website });
    expect(sameRoastery(web("Dark Matter Coffee"), web("Dark Matter Coffee Co."))).toBe(true);
    expect(sameRoastery(web("Café Olé"), web("Cafe Ole Roasters"))).toBe(true);
    expect(sameRoastery(web("One", "https://www.same.com/shop"), web("Two", "https://same.com"))).toBe(true);
    expect(sameRoastery(web("Halsted Street Coffee"), web("Palmer Street Coffee"))).toBe(false);
    // Only words that every roastery uses are no name.
    expect(sameRoastery(web("The Coffee Company"), web("Coffee Roasters"))).toBe(false);
  });
});
