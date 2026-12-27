import { readFileSync } from "node:fs";
import * as ui from "@eightblocks/ui";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(new URL(name, import.meta.url), "utf8");
const written = `${read("./kit.tsx")}${read("./charts.tsx")}${read("../../app/gallery/page.tsx")}`;

describe("the gallery", () => {
  it("shows every piece of the kit", () => {
    const pieces = Object.entries(ui)
      .filter(([name, piece]) => /^[A-Z][a-z]/.test(name) && typeof piece === "function")
      .map(([name]) => name);
    expect(pieces.length).toBeGreaterThan(50);
    expect(pieces.filter((name) => !new RegExp(`<${name}\\b`).test(written))).toEqual([]);
  });
});
