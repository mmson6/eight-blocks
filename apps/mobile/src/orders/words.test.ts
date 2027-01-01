import { describe, expect, it } from "vitest";
import { linesOfName, waysToPay } from "./words";

describe("a name at the counter", () => {
  it("stands below each other", () => {
    expect(linesOfName("Dana Kim")).toEqual(["Dana", "Kim"]);
    expect(linesOfName("  Al   Bo ")).toEqual(["Al", "Bo"]);
    expect(linesOfName("Dana")).toEqual(["Dana"]);
  });

  it("puts short words beside each other, and goes on after a hyphen", () => {
    expect(linesOfName("Juan Carlos de la Cruz Rodriguez")).toEqual([
      "Juan",
      "Carlos de",
      "la Cruz",
      "Rodriguez",
    ]);
    expect(linesOfName("Maria-Fernanda Konstantinopoulos-Wolfeschlegel")).toEqual([
      "Maria-Fernanda",
      "Konstantinopoulos-",
      "Wolfeschlegel",
    ]);
  });
});

describe("how to pay", () => {
  it("names the wallet only where somebody has set it up", () => {
    expect(waysToPay("Google Pay")).toBe("Google Pay or a card");
    expect(waysToPay(null)).toBe("A card");
  });
});
