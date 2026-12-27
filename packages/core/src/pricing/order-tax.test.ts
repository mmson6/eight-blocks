import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { type OrderTaxInput, orderTax, taxedAmount } from "./order-tax";

const guji: OrderTaxInput = {
  coffee: cents(2200),
  paidByUs: cents(300),
  shipping: cents(0),
  pickupOffered: true,
  filedBy: "roastery",
  rateBps: 150,
};

describe("sales tax on an order", () => {
  it("counts the full price while the roastery files, because we pay the $3.00 back to it", () => {
    expect(taxedAmount(guji)).toBe(2200);
    expect(orderTax(guji)).toBe(33);
  });

  it("counts what the customer pays once we are the one who files", () => {
    expect(taxedAmount({ ...guji, filedBy: "eightblocks" })).toBe(1900);
    expect(orderTax({ ...guji, filedBy: "eightblocks" })).toBe(29);
  });

  it("treats points like the discount", () => {
    const withPoints = { ...guji, paidByUs: cents(300 + 368) };
    expect(orderTax(withPoints)).toBe(33);
    expect(taxedAmount({ ...withPoints, filedBy: "eightblocks" })).toBe(1532);
  });

  it("leaves postage out when people could have picked the coffee up", () => {
    const pink = { ...guji, coffee: cents(4200), paidByUs: cents(0), shipping: cents(550) };
    expect(orderTax(pink)).toBe(63);
    // 47.50 x 1.5% = 0.7125
    expect(orderTax({ ...pink, pickupOffered: false })).toBe(71);
  });

  it("gives Dana's payment for two roasteries 96 cents of tax", () => {
    const blueDoor = orderTax(guji);
    const cedar = orderTax({ ...guji, coffee: cents(4200), paidByUs: cents(0), shipping: cents(550) });
    expect(blueDoor + cedar).toBe(96);
    expect(2200 - 300 + 4200 + 550 + blueDoor + cedar).toBe(6746);
  });

  it("refuses amounts that cannot be", () => {
    expect(() => taxedAmount({ ...guji, paidByUs: cents(2300) })).toThrow("never pay more than the coffee");
    for (const part of ["coffee", "paidByUs", "shipping"] as const) {
      expect(() => taxedAmount({ ...guji, [part]: cents(-1) })).toThrow("no negative amounts");
    }
    // Paid with points to the last cent, and a new bag that costs nothing.
    expect(taxedAmount({ ...guji, paidByUs: cents(2200), filedBy: "eightblocks" })).toBe(0);
    expect(taxedAmount({ ...guji, coffee: cents(0), paidByUs: cents(0) })).toBe(0);
  });
});
