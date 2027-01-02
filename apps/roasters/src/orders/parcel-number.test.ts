import { expect, it } from "vitest";
import { inFours, parcelNumber } from "./parcel-number";

const NUMBER = "9400111899223100001234";

it("reads the number of a parcel out of the bars on its label", () => {
  expect(parcelNumber(NUMBER)).toBe(NUMBER);
  // With the ZIP code of the receiver before it, in its short and in its long form.
  expect(parcelNumber(`42060647${NUMBER}`)).toBe(NUMBER);
  expect(parcelNumber(`420606471234${NUMBER}`)).toBe(NUMBER);
  expect(parcelNumber("LZ123456789US")).toBe("LZ123456789US");
});
it("takes no other bars for one", () => {
  for (const other of ["", "036000291452", "https://eightblocks.market/orders/EB-1", "1Z999AA10123456784"])
    expect(parcelNumber(other)).toBeNull();
});
it("writes it as the label does", () => {
  expect(inFours(NUMBER)).toBe("9400 1118 9922 3100 0012 34");
});
