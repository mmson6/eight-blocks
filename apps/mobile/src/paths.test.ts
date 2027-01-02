import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { paths } from "./paths";
import { sheets } from "./sheets";

const app = path.resolve(import.meta.dirname, "../app");
/** "/order/[number]" for app/order/[number]/index.tsx. A folder in brackets of its own is not in the address. */
const pages = readdirSync(app, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !/_layout|\+/.test(f))
  .map((f) =>
    `/${f.split(path.sep).join("/")}`
      .replace(/\.tsx$/, "")
      .replace(/\/\([^)]+\)/g, "")
      .replace(/\/index$/, ""),
  )
  .map((f) => (f === "" ? "/" : f));
const isPage = (address: string): boolean =>
  pages.some((p) => new RegExp(`^${p.replace(/\[[^\]]+\]/g, "[^/]+")}$`).test(address));

describe("the addresses of the app", () => {
  const all = Object.entries(paths).map(([name, to]) => {
    const said = typeof to === "function" ? (to as (...a: unknown[]) => unknown)("a", "b", "c") : to;
    return [name, String(said).split("?")[0] ?? ""] as const;
  });

  it.each(all)("%s is a page", (_, address) => {
    expect(isPage(address)).toBe(true);
  });

  it("every sheet is a page, too", () => {
    expect(sheets.map((s) => `/${s.name}`).filter((address) => !isPage(address))).toEqual([]);
  });
});
