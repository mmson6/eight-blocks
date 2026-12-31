import { describe, expect, it } from "vitest";
import { findByName, nameFits, soundOf } from "./find-name";

describe("finding somebody by what is heard at the counter", () => {
  it.each([
    ["Sean", "Shaun"],
    ["Sean", "Shawn"],
    ["Catherine", "Kathryn"],
    ["Jeff", "Geoff"],
    ["Eric", "Erik"],
    ["Steven", "Stephen"],
    ["Megan", "Meghan"],
    ["Lindsay", "Lindsey"],
    ["Philip", "Filip"],
    ["Sara", "Sarah"],
    ["Aidan", "Ayden"],
    ["Caitlin", "Kaitlyn"],
    ["Zoe", "Zoey"],
    ["Karl", "Carl"],
    ["Marc", "Mark"],
    ["Schmidt", "Shmidt"],
    ["Jon", "John"],
  ])("%s and %s sound alike", (a, b) => {
    expect(soundOf(a)).toBe(soundOf(b));
    expect(nameFits(a, `${b} Miller`)).not.toBeNull();
  });
  it.each([
    ["Dana", "Daniel"],
    ["Mia", "Maya"],
    ["Tom", "Tim"],
    ["Ben", "Dan"],
    ["Lee", "Leo"],
  ])("%s is not found as %s before the right one", (typed, other) => {
    const list = [`${other} Park`, `${typed} Park`];
    expect(findByName(typed, list, (x) => x)[0]).toBe(`${typed} Park`);
  });
  it("knows short names, in both directions", () => {
    expect(nameFits("bob", "Robert Lang")).toBe("short");
    expect(nameFits("Robert", "Bob Lang")).toBe("short");
    expect(nameFits("Kate", "Katherine O’Neil")).toBe("short");
    expect(nameFits("pepe", "José García")).toBe("short");
    expect(nameFits("Chuy", "Jesús Ortega")).toBe("short");
  });
  it("takes the first letters, a last name, and accents as they come", () => {
    expect(nameFits("dan", "Dana Kim")).toBe("begins");
    expect(nameFits("kim", "Dana Kim")).toBe("exact");
    expect(nameFits("dana k", "Dana Kim")).toBe("begins");
    expect(nameFits("oneil", "Kate O’Neil")).toBe("exact");
    expect(nameFits("jose", "José García")).toBe("exact");
    expect(nameFits("dana w", "Dana Kim")).toBeNull();
    expect(nameFits("  ", "Dana Kim")).toBeNull();
  });
  it("finds a name in other letters as it is written, and no other one", () => {
    const shelf = ["박민수", "김정우", "Иван Петров", "Dana Kim"];
    expect(findByName("김정", shelf, (x) => x)).toEqual(["김정우"]);
    expect(findByName("иван", shelf, (x) => x)).toEqual(["Иван Петров"]);
    expect(findByName("최영희", shelf, (x) => x)).toEqual([]);
  });
  it("puts the best one first and keeps the order of the shelf", () => {
    const shelf = ["Dana Webb", "Daniel Ortiz", "Dan Hill", "Danielle Fox", "Omar Diaz"];
    expect(findByName("dan", shelf, (x) => x)).toEqual([
      "Dan Hill",
      "Dana Webb",
      "Daniel Ortiz",
      "Danielle Fox",
    ]);
  });
});
