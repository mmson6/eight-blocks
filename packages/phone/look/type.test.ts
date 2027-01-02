import { describe, expect, it } from "vitest";
import { hasLongWord, roomForLetters, styleOf } from "./type";

describe("a word that is too long for half a line", () => {
  it("is the name of a roaster in Chicago, and no ordinary name", () => {
    expect(["Intelligentsia Coffee", "The Northwestern Avenue Company"].map(hasLongWord)).toEqual([
      true,
      true,
    ]);
    expect(["Cedar & Sons", "Halsted Street Roasters", "First-order-price"].map(hasLongWord)).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe("letters that are higher than their line", () => {
  it("a day of the month has room above, and nothing around it moves", () => {
    const day = styleOf("date");
    const room = roomForLetters(day);
    // 62 high in a line of 52: 23.6 more than the line, half of that above it and half below.
    expect(room?.paddingTop).toBeCloseTo(23.64);
    expect(room?.marginTop).toBeCloseTo(-11.82);
    expect(room?.marginBottom).toBeCloseTo(-11.82);
    const { paddingTop, marginTop, marginBottom } = room as Record<string, number>;
    expect((paddingTop ?? 0) + (marginTop ?? 0) + (marginBottom ?? 0)).toBeCloseTo(0);
  });
  it("what a page has said about its edges stays", () => {
    expect(roomForLetters({ fontSize: 100, lineHeight: 100, marginTop: 8, paddingVertical: 2 })).toEqual({
      paddingTop: 22,
      marginTop: -2,
      marginBottom: -10,
    });
  });
  it("words with a line of their own height stay as they are", () => {
    expect(roomForLetters(styleOf("body"))).toBeNull();
    expect(roomForLetters({ fontSize: 16 })).toBeNull();
  });
});
