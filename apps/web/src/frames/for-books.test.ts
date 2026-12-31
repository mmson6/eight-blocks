import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BOOKS, mayOpen } from "./for-books";

const SHOP = path.resolve(import.meta.dirname, "../../app/roaster/[slug]");
const pages = readdirSync(SHOP, { recursive: true, encoding: "utf8" })
  .filter((file) => path.basename(file) === "page.tsx")
  .map((file) => ({
    page: path.dirname(file),
    text: readFileSync(path.join(SHOP, file), "utf8"),
  }));

describe("what whoever does the taxes may open", () => {
  it("is every page that asks for nothing more than to see money", () => {
    const theirs = pages.filter((p) => /\bonly\(seesMoney\(work\)( \|\| [\w.]+)?\)/.test(p.text));
    expect(BOOKS.toSorted()).toEqual(theirs.map((p) => p.page).sort());
  });

  it("knows a page by its address, and tells one green coffee from the count", () => {
    const uuid = "61369d6c-7833-4a2a-ac4a-afc233a61a52";
    const yes = [
      "tax",
      "/ahead/cash",
      `ahead/green/${uuid}`,
      `/ahead/green/order?lot=${uuid}`,
      "payouts/year/2027",
    ];
    const no = [
      "ahead/green/count",
      "ahead/event",
      `coffees/${uuid}`,
      "/costs/add",
      "review/start/beans",
      "links",
      "",
    ];
    expect(yes.filter((to) => !mayOpen("books", to))).toEqual([]);
    expect(no.filter((to) => mayOpen("books", to))).toEqual([]);
    expect(mayOpen("all", "links")).toBe(true);
    expect(mayOpen("none", "tax")).toBe(false);
  });
});
