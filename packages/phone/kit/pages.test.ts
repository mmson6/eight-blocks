import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makePages } from "./pages";

const { isSheet, isLowSheet, isTall, isTab, sheetsOnTop, afterSignIn } = makePages({
  tabs: ["index", "shop", "orders", "shelf", "search"].map((name) => ({ name })),
  sheets: [
    { name: "bag", tall: true },
    { name: "bag-line" },
    { name: "ship-to" },
    { name: "finished" },
    { name: "buy-again", tall: true },
    { name: "start-regular", tall: true },
    { name: "signin-known" },
    { name: "stickers", tall: "phone" },
  ],
});
const stack = (...names: string[]) => ({
  routes: [{ name: "__root", state: { routes: names.map((name) => ({ name })) } }],
});

describe("a sheet", () => {
  it("is one by the name of its file", () => {
    expect(isSheet("/bag")).toBe(true);
    expect(isSheet("/bag-line?at=2")).toBe(true);
    expect(isSheet("/coffee/blue-door/bag")).toBe(false);
    expect(isSheet("/")).toBe(false);
    expect(isLowSheet("/bag-line")).toBe(true);
    expect(isLowSheet("/bag")).toBe(false);
  });
  it("is as high as its list says, and on a tablet some have room for everything", () => {
    expect(["bag", "ship-to", "stickers"].map((name) => isTall(name, false))).toEqual([true, false, true]);
    expect(["bag", "ship-to", "stickers"].map((name) => isTall(name, true))).toEqual([true, false, false]);
  });

  it("is closed by the one place that opens something", () => {
    const here = path.resolve(import.meta.dirname, "..");
    const places = readdirSync(here, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !/node_modules|\.test\.ts$/.test(f))
      .filter((f) => readFileSync(path.join(here, f), "utf8").includes("router.push("));
    expect(places).toEqual([path.join("kit", "go.ts")]);
  });

  it("closes before a page opens, and so do those below it", () => {
    expect(sheetsOnTop(stack("(tabs)"))).toBe(0);
    expect(sheetsOnTop(stack("(tabs)", "coffee/[shop]/[coffee]"))).toBe(0);
    expect(sheetsOnTop(stack("(tabs)", "bag"))).toBe(1);
    expect(sheetsOnTop(stack("(tabs)", "finished", "buy-again"))).toBe(2);
    // A page between them stays.
    expect(sheetsOnTop(stack("(tabs)", "bag", "checkout", "ship-to"))).toBe(1);
    expect(sheetsOnTop(undefined)).toBe(0);
  });
});

describe("after signing in", () => {
  const coffee = "coffee/[shop]/[coffee]";
  it("goes back to where they were, or opens what they wanted", () => {
    const from = stack("(tabs)", coffee, "signin/index", "signin/email", "signin/code");
    expect(afterSignIn(from, null)).toEqual({ close: 3, open: null });
    expect(afterSignIn(from, "/start-regular?shop=a&coffee=b")).toEqual({
      close: 3,
      open: "/start-regular?shop=a&coffee=b",
    });
    expect(afterSignIn(from, "/coffee/a/b?size=2")).toEqual({ close: 3, open: null });
    expect(afterSignIn(from, "/coffee/a")).toEqual({ close: 3, open: "/coffee/a" });
  });

  it("always goes to a tab, and knows a page from a sheet", () => {
    const from = stack("(tabs)", "signin/index", "signin-known", "signin/name");
    expect(afterSignIn(from, "/orders")).toEqual({ close: 3, open: "/orders" });
    expect(isTab("/")).toBe(true);
    expect(isTab("/search?q=guji")).toBe(true);
    expect(isTab("/shelf-bag/7")).toBe(false);
  });

  it("begins at the first page for somebody who came straight to it", () => {
    expect(afterSignIn(stack("signin/index"), null)).toEqual({ close: 0, open: "/" });
    expect(afterSignIn(undefined, "/orders")).toEqual({ close: 0, open: "/orders" });
  });
});
