import { describe, expect, it } from "vitest";
import { letterAt, letterFor, lettersOf } from "./first-letters";

describe("the letters at the edge of a long shelf", () => {
  it("are the ones that somebody has, once each", () => {
    expect(lettersOf(["Ana R.", "Álvaro M.", "Ben F.", "dana k.", "Dana W."])).toEqual(["A", "B", "D"]);
  });

  it("have a place for a name that begins with something else", () => {
    expect([letterFor("7-Eleven"), letterFor("  Élodie"), letterFor("")]).toEqual(["#", "E", "#"]);
  });

  it("follow a finger, also over both ends", () => {
    const all = ["A", "B", "C", "D"];
    expect([-5, 0, 49, 50, 199, 260].map((y) => letterAt(all, y, 200))).toEqual([
      "A",
      "A",
      "A",
      "B",
      "D",
      "D",
    ]);
    expect(letterAt(all, 10, 0)).toBeNull();
  });
});
