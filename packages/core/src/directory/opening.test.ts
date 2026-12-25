import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { detailsStep, mayTakeOrders, missingToOpen, type OpenShop, type ShopSetup } from "./opening";

const monday = plainDate("2027-04-19");
const ready: ShopSetup = {
  licenseApproved: true,
  licenseValidUntil: plainDate("2027-12-31"),
  shopFilesTax: true,
  taxAccountGiven: true,
  taxRateKnown: true,
  phoneGiven: true,
  agreementSigned: true,
  coffeesOnSale: 5,
  pickupOffered: true,
  shippingOffered: false,
  weSaidYes: true,
};
const missing = (over: Partial<ShopSetup>) => missingToOpen({ ...ready, ...over }, monday);

describe("opening a shop", () => {
  it("opens when everything is there; pickup alone is enough, and so is shipping alone", () => {
    expect(missing({})).toEqual([]);
    expect(missing({ pickupOffered: false, shippingOffered: true })).toEqual([]);
    expect(missing({ licenseValidUntil: null })).toEqual([]);
  });

  it("names everything that is missing at once, so nobody is sent back twice", () => {
    expect(
      missing({ licenseApproved: false, agreementSigned: false, coffeesOnSale: 0, pickupOffered: false }),
    ).toEqual(["license", "agreement", "coffee", "pickup_or_shipping"]);
    expect(missing({ weSaidYes: false })).toEqual(["our_look"]);
    expect(missing({ phoneGiven: false })).toEqual(["phone"]);
  });

  it("a shop that files the sales tax needs its account at the state, and only then", () => {
    expect(missing({ taxAccountGiven: false })).toEqual(["tax_account"]);
    expect(missing({ taxAccountGiven: false, shopFilesTax: false })).toEqual([]);
  });

  it("nobody opens in a town whose sales tax we have not looked up", () => {
    expect(missing({ taxRateKnown: false })).toEqual(["tax_rate"]);
    expect(missing({ taxRateKnown: false, shopFilesTax: false })).toEqual(["tax_rate"]);
  });

  it("a license has to hold on the day it opens, not on the day we look", () => {
    expect(missing({ licenseValidUntil: plainDate("2027-04-18") })).toEqual(["license"]);
    expect(missing({ licenseValidUntil: monday })).toEqual([]);
  });
});

describe("staying open", () => {
  const open: OpenShop = {
    licenseApproved: true,
    licenseValidUntil: plainDate("2027-05-31"),
    bankConnected: false,
    daysSinceFirstOrder: null,
    detailsAsked: null,
    newAgreementFrom: null,
  };
  const may = (over: Partial<OpenShop>, day = "2027-04-19") =>
    mayTakeOrders({ ...open, ...over }, plainDate(day), 14);

  it("the bank can wait 14 days after the first order, and forever before it", () => {
    expect(may({})).toBe("yes");
    expect(may({ daysSinceFirstOrder: 14 })).toBe("yes");
    expect(may({ daysSinceFirstOrder: 15 })).toBe("bank_missing");
    expect(may({ daysSinceFirstOrder: 200, bankConnected: true })).toBe("yes");
  });

  it("new orders stop on the day after the license ran out", () => {
    expect(may({}, "2027-05-31")).toBe("yes");
    expect(may({}, "2027-06-01")).toBe("license_ran_out");
  });

  it("the yearly question: ten days, a second letter, ten more, and only then a stop", () => {
    const on = plainDate("2028-01-03");
    const againOn = plainDate("2028-01-14");
    expect(detailsStep({ on, againOn: null }, plainDate("2028-01-13"))).toBe("wait");
    expect(detailsStep({ on, againOn: null }, againOn)).toBe("ask_again");
    expect(detailsStep({ on, againOn }, plainDate("2028-01-24"))).toBe("wait");
    const asked = { licenseValidUntil: null, detailsAsked: { on, againOn } };
    expect(may(asked, "2028-01-24")).toBe("yes");
    expect(may(asked, "2028-01-25")).toBe("details_unconfirmed");
    // Our second letter is what starts the last ten days. If we forget it, nobody is stopped.
    expect(may({ ...asked, detailsAsked: { on, againOn: null } }, "2028-03-01")).toBe("yes");
  });

  it("a new agreement counts from its first day, not from the day we wrote about it", () => {
    const newAgreementFrom = plainDate("2027-05-20");
    expect(may({ newAgreementFrom }, "2027-05-19")).toBe("yes");
    expect(may({ newAgreementFrom }, "2027-05-20")).toBe("agreement_missing");
  });
});
