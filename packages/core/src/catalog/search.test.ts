import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { type Findable, searchCoffees } from "./search";

const coffee = (name: string, roaster: string, miles: number, roast: string, facts: string): Findable => ({
  name,
  roaster,
  neighborhood: roaster === "North Branch Roasting" ? "Ravenswood" : "Logan Square",
  facts,
  roasteryId: roaster,
  miles,
  place: 1,
  readyRoastedOn: roast.startsWith("ready ") ? plainDate(roast.slice(6)) : null,
  nextRoastOn: plainDate(roast.replace("ready ", "")),
});
const MENU = [
  coffee(
    "Ethiopia Guji Hambela",
    "Blue Door Roasters",
    0.8,
    "2027-04-20",
    "natural jasmine peach Fruity and bright",
  ),
  coffee("Guatemala Huehuetenango", "North Branch Roasting", 3.1, "ready 2027-04-14", "washed cocoa orange"),
  coffee("Costa Rica Tarrazú", "Cedar & Sons Coffee", 4.2, "2027-04-16", "honey orange almond"),
];
const found = (typed: string) =>
  searchCoffees(typed, MENU).map((c) => c.name.split(" ").slice(0, 2).join(" "));

describe("searchCoffees", () => {
  it("finds beginnings while somebody types, in the usual order (App 3.27)", () => {
    expect(found("gu")).toEqual(["Guatemala Huehuetenango", "Ethiopia Guji"]);
    expect(found("guji")).toEqual(["Ethiopia Guji"]);
  });
  it("does not mind accents, capitals, or one wrong letter in a longer word", () => {
    expect(found("tarrazu")).toEqual(["Costa Rica"]);
    expect(found("Etiopia")).toEqual(["Ethiopia Guji"]);
    expect(found("guatamala")).toEqual(["Guatemala Huehuetenango"]);
    expect(found("gujo")).toEqual([]); // four letters: too short to guess
  });
  it("needs every word, and looks in the roaster, the place and the notes too", () => {
    expect(found("orange honey")).toEqual(["Costa Rica"]);
    expect(found("north branch")).toEqual(["Guatemala Huehuetenango"]);
    expect(found("logan square natural")).toEqual(["Ethiopia Guji"]);
  });
  it("puts a hit in the name before a hit in the notes", () => {
    const peach = coffee("Peach Blend", "Blue Door Roasters", 0.8, "2027-04-29", "medium");
    expect(searchCoffees("peach", [...MENU, peach]).map((c) => c.name)).toEqual([
      "Peach Blend",
      "Ethiopia Guji Hambela",
    ]);
  });
  it("finds nothing for nothing, and nothing for a coffee nobody sells", () => {
    expect(found("  ")).toEqual([]);
    expect(found("geisha")).toEqual([]);
  });
});
