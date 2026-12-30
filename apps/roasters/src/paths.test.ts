import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// A link to a page that nobody has made leads nowhere, and no compiler sees it. So this reads the addresses out of the code, and looks for their
// pages: in this app, and on the website for what opens in it.

const ROOT = path.resolve(import.meta.dirname, "../../..");
const under = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir), { recursive: true, encoding: "utf8" }).map((f) =>
    f.replaceAll("\\", "/"),
  );

const SRC = under("apps/roasters/src")
  .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."))
  .map((f) => ({ file: f, text: readFileSync(path.join(ROOT, "apps/roasters/src", f), "utf8") }));

/** "/order/[number]" as a pattern: one part of an address may be anything. */
const patternOf = (page: string) =>
  new RegExp(
    `^${page
      .replace(/\[[^\]]+\]/g, "\u0000")
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replaceAll("\u0000", "[^/]+")}$`,
  );
const leadsTo = (pages: readonly string[], address: string): boolean => {
  const plain = address
    .replace(/\$\{.*?\}\)*/g, "x")
    .replace(/[?#].*$/, "")
    .replace(/(.)\/$/, "$1");
  return pages.some((p) => patternOf(p).test(plain));
};
const found = (text: string, look: RegExp): string[] => [...text.matchAll(look)].map((m) => m[1] ?? "");

describe("every link has its page", () => {
  it("in the app", () => {
    const pages = under("apps/roasters/app")
      .filter((f) => f.endsWith(".tsx") && !path.basename(f).startsWith("_"))
      .map(
        (f) =>
          `/${f
            .replace(/\.tsx$/, "")
            .replace(/\([^)]*\)\//, "")
            .replace(/(^|\/)index$/, "")}`,
      );
    const { text } = SRC.find((s) => s.file === "paths.ts") ?? { text: "" };
    const all = found(text, /\b(?:at|q)\(\s*[`"](\/[^`"]*)/g);
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((a) => !leadsTo(pages, a))).toEqual([]);
  });

  it("of the shop, on the website", () => {
    const dir = "apps/web/app/roaster/[slug]";
    const pages = under(dir)
      .filter((f) => path.basename(f) === "page.tsx")
      .map((f) => `/${f.replace(/\/?page\.tsx$/, "")}`);
    const all = SRC.flatMap(({ file, text }) =>
      found(text, /(?:paths\.web\(|\bpage: |\bweb: |\bto: )[`"](\/[^`"]*)/g).map((address) => ({
        file,
        address,
      })),
    );
    expect(all.length).toBeGreaterThan(20);
    expect(all.filter(({ address }) => !leadsTo(pages, address))).toEqual([]);
  });
});
