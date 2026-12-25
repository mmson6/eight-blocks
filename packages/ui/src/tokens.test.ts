import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type ColorToken, color, contrastRatio, cssVar, placeColor } from "./tokens";

const css = readFileSync(path.join(import.meta.dirname, "tokens.css"), "utf8");

describe("design tokens", () => {
  it("tokens.css and tokens.ts carry the same colors", () => {
    for (const token of Object.keys(color) as ColorToken[]) {
      const match = css.match(new RegExp(`${cssVar(token)}:\\s*(#[0-9a-fA-F]{6});`));
      expect(match?.[1]?.toUpperCase(), cssVar(token)).toBe(color[token]);
    }
  });

  // The two pairs docs/DESIGN.md promises pass 4.5:1 for normal text.
  it("white text on the accent passes 4.5:1", () => {
    expect(contrastRatio(color.onAccent, color.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("accent text on the surface color passes 4.5:1", () => {
    expect(contrastRatio(color.accent, color.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it("every text color passes 4.5:1 on both backgrounds", () => {
    for (const background of [color.bg, color.surface]) {
      for (const text of [color.ink, color.inkMuted, color.error, color.warning]) {
        expect(contrastRatio(text, background), text).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("text on the dark side of our own pages passes 4.5:1", () => {
    for (const text of [color.onInk, color.onInkMuted, color.onInkAccent]) {
      expect(contrastRatio(text, color.ink), text).toBeGreaterThanOrEqual(4.5);
    }
  });

  // A colored bar is not text: 3:1 against the page is the rule for something that carries meaning.
  it("the four places can be seen on white", () => {
    for (const [place, hex] of Object.entries(placeColor)) {
      expect(contrastRatio(hex, color.bg), place).toBeGreaterThanOrEqual(3);
    }
  });
});
