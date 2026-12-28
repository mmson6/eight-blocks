import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import links from "../../../app-links.json";
import { inTheApp } from "./links";

const app = path.resolve(import.meta.dirname, "../app");
const pages = readdirSync(app, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !/_layout|\+/.test(f))
  .map((f) => {
    const address = `/${f.split(path.sep).join("/")}`
      .replace(/\.tsx$/, "")
      .replace(/\/\([^)]+\)/g, "")
      .replace(/\/index$/, "");
    return new RegExp(`^${(address || "/").replace(/\[[^\]]+\]/g, "[^/]+")}$`);
  });

/** An address that the phones give to the app, by the list in app-links.json. */
const opens = (address: string): boolean => {
  const [plain = ""] = address.split("?");
  const [, , what] = plain.split("/");
  const isNever = links.never.some((n) =>
    new RegExp(`^${n.replace(/\*/g, "[^/]+").replace(/\[\^\/\]\+$/, ".+")}$`).test(plain),
  );
  return (
    !isNever &&
    (links.exact.includes(plain) ||
      links.start.some((s) => plain.startsWith(s)) ||
      links.city.includes(what ?? ""))
  );
};

describe("the list of addresses that open the app", () => {
  it.each([
    ...links.exact,
    "/hi/dana7",
    "/orders",
    "/orders/EB-1042",
    "/orders/regular/5",
    "/receipt/abc",
    "/stopped/9",
    "/chicago/coffee",
    "/chicago/coffee/blue-door/guji",
    "/chicago/roasters/blue-door",
    "/chicago/search?q=guji",
  ])("%s has a page in the app", (address) => {
    expect(opens(address)).toBe(true);
    expect(inTheApp(address)).not.toBeNull();
  });

  it.each([
    "/roaster/blue-door/orders",
    "/roaster/blue-door/coffee/7",
    "/receipt/abc/not-me",
    "/account/copy/abc",
    "/account/emails",
    "/admin/problems",
    "/gift/abc",
    "/stop/abc",
  ])("%s is left to the browser", (address) => {
    expect(opens(address)).toBe(false);
  });
});

describe("a link of the website, and a notice", () => {
  it.each([
    ["/", "/"],
    ["https://eightblocks.market/chicago", "/"],
    ["/chicago/coffee", "/coffees"],
    [
      "/chicago/coffee/blue-door/ethiopia-guji-hambela?grams=340&grind=drip",
      "/coffee/blue-door/ethiopia-guji-hambela",
    ],
    ["/chicago/roasters", "/roasters"],
    ["/chicago/roasters/blue-door", "/roaster/blue-door"],
    ["/bag", "/bag"],
    ["/orders", "/orders"],
    ["/orders/EB-1042", "/order/EB-1042"],
    ["/orders/EB-1042/again?item=7&answer=yes", "/again/EB-1042?item=7"],
    ["/orders/EB-1042/problem/counter?what=given_to_someone_else", "/problem/EB-1042/counter"],
    ["/orders/EB-1042/problem/missing", "/problem/EB-1042/missing"],
    ["/orders/EB-1042/report/7", "/report/EB-1042/7"],
    ["/orders/EB-1042/report/7/right?answer=no", "/right?number=EB-1042&id=7"],
    ["/orders/EB-1042/report/7/again", "/look-again?number=EB-1042&id=7"],
    ["/orders/EB-1042/stopped/9", "/stopped/EB-1042/9"],
    ["/orders/EB-1042/talk", "/talk/EB-1042"],
    ["/orders/regular", "/regulars"],
    ["/orders/regular/5?look=card", "/regular/5"],
    ["/orders/regular/5/change", "/regular-change?id=5"],
    ["/account", "/you"],
    ["/account/points", "/points"],
    ["/account/delete", "/leave"],
    ["/help/talk", "/help"],
    ["/privacy", "/legal/privacy"],
    ["/taste?step=2", "/my-taste"],
    ["/orders/find", "/find-order"],
    ["/receipt/abc", "/open-receipt?token=abc"],
    ["/receipt/abc?to=%2Forders%2FEB-1042%2Fship", "/open-receipt?token=abc&to=%2Forders%2FEB-1042%2Fship"],
    ["/hi/dana7", "/hi/dana7"],
    ["/shelf", "/shelf"],
    // The coffees of a set have an id of two parts.
    ["/shelf/1f:2e", "/shelf-bag/1f%3A2e"],
    [
      "/shelf/again/blue-door/ethiopia-guji-hambela",
      "/buy-again?shop=blue-door&coffee=ethiopia-guji-hambela",
    ],
  ])("%s opens %s", (address, page) => {
    expect(inTheApp(address)).toBe(page);
    const [plain = ""] = page.split("?");
    expect(pages.some((p) => p.test(plain))).toBe(true);
  });

  it.each([
    "/account/emails",
    "/for-roasteries",
    "/roaster",
    "/roaster/blue-door/orders",
    "/receipt/abc/not-me",
    "/account/copy/abc",
    "/chicago/near/logan-square",
    "/gift/abc",
  ])("%s stays in the browser", (address) => {
    expect(inTheApp(address)).toBeNull();
  });
});
