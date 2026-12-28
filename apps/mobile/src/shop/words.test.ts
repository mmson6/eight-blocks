import { shortCoffee } from "@eightblocks/words";
import { describe, expect, it } from "vitest";
import { byText, whereText } from "./words";

describe("little room", () => {
  it.each([
    ["Ethiopia Guji Hambela", "Guji Hambela"],
    ["Colombia Pink Bourbon", "Pink Bourbon"],
    ["Costa Rica Tarrazú", "Costa Rica Tarrazú"],
    ["Honduras Marcala", "Honduras Marcala"],
    ["Decaf Peru Cajamarca", "Decaf Peru Cajamarca"],
    ["House Espresso", "House Espresso"],
    ["Peru San Ignacio", "San Ignacio"],
  ])("%s is %s", (name, short) => expect(shortCoffee(name)).toBe(short));

  it("says until when", () => {
    const zone = "America/Chicago";
    expect(byText("2027-04-15T23:00:00.000Z", zone, "2027-04-15")).toBe("By 6:00 pm today");
    expect(byText("2027-04-19T23:00:00.000Z", zone, "2027-04-15")).toBe("By Mon, 6:00 pm");
    expect(byText("2027-04-21T17:00:00.000Z", zone, "2027-04-15")).toBe("By Wed, noon");
  });

  it("says where, as far as it is known", () => {
    expect(whereText("Logan Square", 0.8)).toBe("Logan Square, 0.8 mi");
    expect(whereText(null, null)).toBe("");
  });
});
