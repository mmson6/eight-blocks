import { describe, expect, it } from "vitest";
import { colorOf } from "./color";

const of = (notes: readonly string[], o: Partial<Parameters<typeof colorOf>[0]> = {}) =>
  colorOf({ chosen: null, decaf: false, taste: null, notes, ...o });

describe("the color of a coffee", () => {
  it("is what it tastes of, the first note that has a color", () => {
    expect(of(["raspberry", "cane sugar", "lime"])).toBe("raspberry");
    expect(of(["honey", "orange", "almond"])).toBe("honey");
    expect(of(["blackcurrant", "grapefruit"])).toBe("currant");
    expect(of(["Lemon", "bergamot", "honey"])).toBe("lemon");
    expect(of(["caramel", "red apple", "cocoa"])).toBe("caramel");
    expect(of(["something new", "plum"])).toBe("plum");
  });

  it("a flower or a tea counts only when there is no fruit", () => {
    expect(of(["jasmine", "peach", "black tea"])).toBe("peach");
    expect(of(["jasmine", "black tea"])).toBe("blossom");
  });

  it("tells dark chocolate from milk chocolate, and a green apple from a red one", () => {
    expect(of(["dark chocolate", "cherry"])).toBe("chocolate");
    expect(of(["milk chocolate", "pecan"])).toBe("cocoa");
    expect(of(["green apple"])).toBe("lime");
    expect(of(["red apple"])).toBe("rust");
  });

  it("a decaf is always sage, unless the shop chose something else", () => {
    expect(of(["raspberry"], { decaf: true })).toBe("sage");
    expect(of(["raspberry"], { decaf: true, chosen: "plum" })).toBe("plum");
  });

  it("without a note that we know it goes by the taste, and without that it is plain", () => {
    expect(of(["umami"], { taste: "bold_dark" })).toBe("chocolate");
    expect(of([])).toBe("straw");
  });
});
