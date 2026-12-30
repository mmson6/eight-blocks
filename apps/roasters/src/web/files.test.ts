import { readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { isFile, shopPath } from "./files";

const OF_A_SHOP = new URL("../../../web/app/roaster/[slug]/", import.meta.url);

it("knows every address of a shop that gives a file, and takes no page for one", () => {
  const all = readdirSync(OF_A_SHOP, { recursive: true, encoding: "utf8" });
  const files = all
    .filter((f) => /(^|\/)route\.tsx?$/.test(f))
    .map((f) => `/${f.replace(/\/route\.tsx?$/, "")}`);
  expect(files.length).toBeGreaterThan(5);
  expect(files.filter((f) => !isFile(`${f}?year=2026`))).toEqual([]);
  const pages = all
    .filter((f) => /(^|\/)page\.tsx$/.test(f))
    .map((f) => `/${f.replace(/\/?page\.tsx$/, "")}`);
  expect(pages.length).toBeGreaterThan(40);
  expect(pages.filter((p) => isFile(p))).toEqual([]);
});

it("reads the page of a shop out of an address, and only of this shop", () => {
  expect(shopPath("https://eightblocks.market/roaster/blue-door/payouts?month=4#top", "blue-door")).toBe(
    "/payouts?month=4",
  );
  expect(shopPath("https://eightblocks.market/roaster/blue-door", "blue-door")).toBe("/");
  expect(shopPath("https://eightblocks.market/roaster/blue-door?x=1", "blue-door")).toBe("/?x=1");
  expect(shopPath("https://eightblocks.market/roaster/blue-door-two/payouts", "blue-door")).toBeNull();
  expect(shopPath("https://connect.stripe.com/setup", "blue-door")).toBeNull();
});
