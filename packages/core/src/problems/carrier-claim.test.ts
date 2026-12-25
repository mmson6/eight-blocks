import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import { carrierClaim } from "./carrier-claim";

const mailed = plainDate("2027-04-16");

describe("a claim at the mail", () => {
  it("waits 15 days for a lost box, and has until day 60", () => {
    expect(carrierClaim("lost", cents(48_13), mailed, plainDate("2027-04-24"))).toEqual({
      kind: "lost",
      worth: 48_13,
      from: "2027-05-01",
      until: "2027-06-15",
    });
  });

  it("can be sent at once for a damaged one", () => {
    expect(carrierClaim("damaged", cents(20_00), mailed, plainDate("2027-04-19")).from).toBe("2027-04-19");
  });

  it("never asks for more than the label covers, and never for a day that is over", () => {
    const late = carrierClaim("damaged", cents(250_00), mailed, plainDate("2027-08-01"));
    expect(late.worth).toBe(100_00);
    expect(late.from).toBe(late.until);
  });
});
