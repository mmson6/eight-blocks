import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sheets } from "./sheets";

describe("the sheets of this app", () => {
  it("have a file each", () => {
    const files = readdirSync(path.resolve(import.meta.dirname, "../app"));
    expect(sheets.map((s) => s.name).filter((name) => !files.includes(`${name}.tsx`))).toEqual([]);
  });

  it("open and close in the kit, and nowhere else", () => {
    const src = import.meta.dirname;
    const places = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"))
      .filter((f) => readFileSync(path.join(src, f), "utf8").includes("router.push("));
    expect(places).toEqual([]);
  });
});
