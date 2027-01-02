import { CoffeeColor } from "@eightblocks/contracts";
import { COFFEE_FIELDS } from "@eightblocks/words";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
const { colorsOf, contrastOf: contrast, fieldOf, paleOn, SIGNS } = await import("./colors");

describe("words can be read", () => {
  it("counts as the rules for the web do", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  });

  it("knows every color that our server knows", () => {
    expect(Object.keys(COFFEE_FIELDS).sort()).toEqual([...CoffeeColor.options].sort());
  });

  it.each(CoffeeColor.options)("on %s", (color) => {
    const { field, ink, soft } = fieldOf(color);
    expect(contrast(field, ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(field, soft)).toBeGreaterThanOrEqual(4.5);
    // A quiet button on it.
    const pale = paleOn(fieldOf(color));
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
