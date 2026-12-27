import { expect, it } from "vitest";
import { sentByUs } from "./sent-by-us";

it("says on their website that somebody came from us", () => {
  expect(sentByUs("https://boulevard-roasting.example")).toBe(
    "https://boulevard-roasting.example/?utm_source=eightblocks",
  );
  expect(sentByUs("https://shop.example/coffee?view=all%20bags#visit")).toBe(
    "https://shop.example/coffee?view=all%20bags&utm_source=eightblocks#visit",
  );
});

it("leaves a mark of their own, and an address that is none", () => {
  expect(sentByUs("https://shop.example/?utm_source=map")).toBe("https://shop.example/?utm_source=map");
  expect(sentByUs("shop.example")).toBe("shop.example");
});
