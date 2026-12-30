import { expect, it } from "vitest";
import { oddDelivery, pounds } from "./arrived-rules";

it("reads a weight as people write it", () => {
  expect(pounds("132")).toBe(132);
  expect(pounds(" 60 kg ")).toBe(132.28);
  expect(pounds("11.5lb")).toBe(11.5);
  for (const text of ["", "0", "a bag", "12,5"]) expect(pounds(text)).toBeNull();
});

it("asks once more about what cannot be right", () => {
  const usual = { aPound: 540, before: 525, today: null };
  expect(oddDelivery(usual)).toBeNull();
  expect(oddDelivery({ ...usual, aPound: 1080 })).toContain("$5.25 a pound, and now it is $10.80");
  expect(oddDelivery({ ...usual, aPound: 240 })).toContain("now only $2.40");
  expect(oddDelivery({ ...usual, before: null })).toBeNull();
  expect(oddDelivery({ ...usual, today: { pounds: 132, by: "Mia" } })).toBe(
    "132 pounds of it came in today already, says Mia. Is this another delivery?",
  );
});
