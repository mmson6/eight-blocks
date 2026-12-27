import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { color, placeColor } from "./tokens";

const css = readFileSync(path.join(import.meta.dirname, "tokens.css"), "utf8");

type ColorToken = keyof typeof color;
/** camelCase token name → the CSS custom property that carries it. */
function cssVar(token: ColorToken): string {
  return `--color-${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** WCAG 2 contrast ratio between two hex colors, 1 to 21. */
function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.replace("#", ""), 16);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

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
