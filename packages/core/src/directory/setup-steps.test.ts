import { describe, expect, it } from "vitest";
import { type SetupFacts, stepsLeft } from "./setup-steps";

const ready: SetupFacts = {
  legalNameGiven: true,
  addressGiven: true,
  taxAccountGiven: true,
  license: "approved",
  coffeesOnSale: 5,
  roastDays: 1,
  pickup: true,
  ships: false,
  hoursGiven: true,
  photos: 1,
  storyWritten: true,
  agreementSigned: true,
  bankReady: true,
};

describe("the seven steps", () => {
  it("has nothing left when everything is there", () => {
    expect(stepsLeft(ready)).toEqual([]);
  });
  it("starts with all seven", () => {
    expect(
      stepsLeft({
        legalNameGiven: false,
        addressGiven: false,
        taxAccountGiven: false,
        license: null,
        coffeesOnSale: 0,
        roastDays: 0,
        pickup: false,
        ships: false,
        hoursGiven: false,
        photos: 0,
        storyWritten: false,
        agreementSigned: false,
        bankReady: false,
      }),
    ).toHaveLength(7);
  });
  it("does not wait for us: a license that nobody has looked at is done, a refused one is not", () => {
    expect(stepsLeft({ ...ready, license: "pending" })).toEqual([]);
    expect(stepsLeft({ ...ready, license: "rejected" })).toEqual(["business"]);
  });
  it("needs opening hours only for pickup", () => {
    expect(stepsLeft({ ...ready, hoursGiven: false })).toEqual(["ways"]);
    expect(stepsLeft({ ...ready, hoursGiven: false, pickup: false, ships: true })).toEqual([]);
  });
  it("wants a photo and a story", () => {
    expect(stepsLeft({ ...ready, photos: 0 })).toEqual(["page"]);
    expect(stepsLeft({ ...ready, storyWritten: false })).toEqual(["page"]);
  });
});
