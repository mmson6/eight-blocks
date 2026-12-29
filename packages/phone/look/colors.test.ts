import { CoffeeColor } from "@eightblocks/contracts";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
const { colorsOf, fieldOf, paleOn, SIGNS } = await import("./colors");

const channel = (hex: string, at: number): number => {
  const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const light = (hex: string): number =>
  0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
const contrast = (a: string, b: string): number => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** What one sees when "rgba(255,255,255,0.42)" lies on a color. */
const mixed = (ground: string, over: string): string => {
  const [r = 0, g = 0, b = 0, a = 1] = [...over.matchAll(/[\d.]+/g)].map(Number);
  const at = (i: number) => Number.parseInt(ground.slice(i, i + 2), 16);
  const mix = [r * a + at(1) * (1 - a), g * a + at(3) * (1 - a), b * a + at(5) * (1 - a)];
  return `#${mix.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
};

describe("words can be read", () => {
  it.each(CoffeeColor.options)("on %s", (color) => {
    const { field, ink, soft } = fieldOf(color);
    expect(contrast(field, ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(field, soft)).toBeGreaterThanOrEqual(4.5);
    // A quiet button on it.
    const pale = mixed(field, paleOn(fieldOf(color)));
    expect(contrast(pale, ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(pale, soft)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([false, true])("on the page, dark: %s", (isDark) => {
    const c = colorsOf(isDark);
    for (const ground of [c.page, c.card, c.sheet, c.raised])
      for (const word of [c.ink, c.soft, c.link, c.danger])
        expect(contrast(ground, word), `${word} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.blue, c.onBlue)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.paleBlue, c.onPaleBlue)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.paleDanger, c.danger)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.paleDanger, c.onPaleDanger)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.amber, c.onAmber)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.paleGreen, c.onPaleGreen)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.chosen, c.ink)).toBeGreaterThanOrEqual(4.5);
    for (const word of [c.onNow, c.softNow]) expect(contrast(c.now, word)).toBeGreaterThanOrEqual(4.5);
    // Not a word, but a thing to press.
    for (const ground of [c.page, c.card, c.sheet])
      expect(contrast(ground, c.ring)).toBeGreaterThanOrEqual(3);
  });

  it("a sign on its ground stands out", () => {
    for (const ground of Object.values(SIGNS)) expect(contrast(ground, "#FFFFFF")).toBeGreaterThanOrEqual(3);
  });
});
