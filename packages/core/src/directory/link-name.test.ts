import { describe, expect, it } from "vitest";
import { linkNameFor } from "./link-name";

const taken = new Set(["bluedoor", "bluedoorchicago", "chicago"]);
const made = (name: string, city = "Chicago") => linkNameFor(name, city, (n) => taken.has(n));

describe("linkNameFor", () => {
  it.each([
    ["Cedar & Sons Coffee", "cedarsons"],
    ["Halsted Street Coffee", "halstedstreet"],
    ["North Branch Roasting", "northbranch"],
    ["Café Olé", "ole"],
    ["Joe’s Coffee Co.", "joes"],
  ])("%s → %s", (name, link) => {
    expect(made(name)).toBe(link);
  });
  it("never takes a word that is ours, or the name of a city we are in", () => {
    expect(made("Help Coffee")).toBe("helpcoffee");
    expect(made("Chicago Coffee Roasters")).toBe("chicagocoffeeroasters");
    expect(made("The Coffee Company")).toBe("thecoffeecompany");
    expect(made("Press Coffee")).toBe("presscoffee");
    expect(made("Evanston Coffee Roasters", "Evanston")).toBe("evanstoncoffeeroasters");
  });
  it("finds an address also for a name without Latin letters", () => {
    expect(made("커피", "Skokie")).toBe("roasterskokie");
  });
  it("adds the city, then a number, when the name is taken", () => {
    expect(made("Blue Door Roasters", "Milwaukee")).toBe("blue door roasters".replaceAll(" ", ""));
    taken.add("bluedoorroasters");
    expect(made("Blue Door Roasters", "Milwaukee")).toBe("bluedoormilwaukee");
    expect(made("Blue Door Roasters", "Chicago")).toBe("bluedoorchicago2");
  });
  it("is never too long to type", () => {
    const long = "The Extraordinarily Careful Single Origin Roasting Company of Evanston";
    expect(made(long, "Evanston").length).toBeLessThanOrEqual(30);
  });
});
