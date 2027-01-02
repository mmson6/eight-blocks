import { describe, expect, it } from "vitest";
import { coffeeOn, gramsIn, nameOn, type ReadLine, readLabel, roastDateIn } from "./label";

const TODAY = "2027-04-27";
const lines = (...texts: string[]) => texts.map((text) => ({ text }));

describe("the roast date", () => {
  it.each([
    ["Roasted 4/16/27", "2027-04-16"],
    ["ROASTED ON 04.16.2027", "2027-04-16"],
    ["Roast date: 04-16-27", "2027-04-16"],
    ["Roasted Apr 16, 2027", "2027-04-16"],
    ["ROASTED APRIL 16TH 2027", "2027-04-16"],
    ["16 APR 2027", "2027-04-16"],
    ["16-APR-27", "2027-04-16"],
    ["16APR27", "2027-04-16"],
    ["Apr 16 '27", "2027-04-16"],
    ["2027-04-16", "2027-04-16"],
    // Nobody writes the year on a stamp. It is the last time that day was.
    ["Roasted Apr 16", "2027-04-16"],
    ["roasted 4/16", "2027-04-16"],
    ["Roasted Dec 28", "2026-12-28"],
    // The day first, because there is no month 16.
    ["16/04/2027", "2027-04-16"],
    // A camera reads letters where digits are.
    ["Roasted O4/16/2O27", "2027-04-16"],
  ])("%s", (text, on) => {
    expect(roastDateIn(lines(text), TODAY)).toBe(on);
  });

  it("is not the day until which it is good, and not one that has not been yet", () => {
    expect(roastDateIn(lines("Best by 4/16/27"), TODAY)).toBeNull();
    expect(roastDateIn(lines("Best by", "4/16/27"), TODAY)).toBeNull();
    expect(roastDateIn(lines("Roasted 6/16/27"), TODAY)).toBeNull();
    expect(roastDateIn(lines("Roasted Jun 16, 2027"), TODAY)).toBeNull();
    expect(roastDateIn(lines("Crop of Apr 2027"), TODAY)).toBeNull();
    expect(roastDateIn(lines("Est. 2/14/2009"), TODAY)).toBeNull();
    expect(roastDateIn(lines("Batch 14/88/27"), TODAY)).toBeNull();
    expect(roastDateIn(lines("12 oz (340 g)"), TODAY)).toBeNull();
  });

  it("is the one that says so, if there are several", () => {
    expect(roastDateIn(lines("Packed 4/20/27", "Roasted 4/16/27", "Best by 7/16/27"), TODAY)).toBe(
      "2027-04-16",
    );
    expect(roastDateIn(lines("Roasted on", "4/16/27", "4/20/27"), TODAY)).toBe("2027-04-16");
  });
});

describe("the weight", () => {
  it.each([
    ["NET WT 12 OZ (340 g)", 340],
    ["340g", 340],
    ["10.5oz", 298],
    ["2 lb", 907],
    ["1 LBS", 454],
    ["1 kg", 1000],
    ["250 g", 250],
    ["Grown at 1900 m", null],
    ["2 oz sample 8 oz", 57],
  ])("%s", (text, grams) => {
    expect(gramsIn(lines(text))).toBe(grams);
  });
});

const PINK = { id: "1", name: "Colombia Pink Bourbon", shop: "Cedar & Sons Coffee" };
const OTHER_PINK = { id: "2", name: "Pink Bourbon", shop: "North Branch Roasting" };
const GUJI = { id: "3", name: "Ethiopia Guji Hambela", shop: "Blue Door Roasters" };
const HOUSE = { id: "4", name: "House Blend", shop: "Blue Door Roasters" };
const SONS_HOUSE = { id: "5", name: "House Blend", shop: "Cedar & Sons Coffee" };
const KNOWN = [PINK, OTHER_PINK, GUJI, HOUSE, SONS_HOUSE];

describe("the coffee", () => {
  it("is found over several lines, and its roaster tells two of the same name apart", () => {
    expect(coffeeOn(lines("CEDAR & SONS", "Colombia", "Pink Bourbon"), KNOWN)).toBe(PINK);
    expect(coffeeOn(lines("North Branch", "Pink Bourbon"), KNOWN)).toBe(OTHER_PINK);
    expect(coffeeOn(lines("House Blend", "Cedar & Sons Coffee"), KNOWN)).toBe(SONS_HOUSE);
  });
  it("forgives one wrong letter, and accents", () => {
    expect(coffeeOn(lines("Ethiopia", "Guji Harnbela"), KNOWN)).toBe(GUJI);
    expect(coffeeOn(lines("ETHIOPIA GUJI HAMBELLA", "BLUE DOOR"), KNOWN)).toBe(GUJI);
    const tarrazu = { id: "6", name: "Costa Rica Tarrazú", shop: "Cedar & Sons Coffee" };
    expect(coffeeOn(lines("COSTA RICA TARRAZU"), [tarrazu])).toBe(tarrazu);
  });
  it("is not made up", () => {
    expect(coffeeOn(lines("Ethiopia", "Sidama"), KNOWN)).toBeNull();
    expect(coffeeOn(lines("Kenya Karimikui", "Halsted Street Coffee"), KNOWN)).toBeNull();
    // Only the roaster is on it.
    expect(coffeeOn(lines("Blue Door Roasters", "Gift card"), KNOWN)).toBeNull();
    // "House" alone is on many bags.
    expect(coffeeOn(lines("House", "Halsted Street"), KNOWN)).toBeNull();
  });
});

const line = (text: string, size: number, top: number): ReadLine => ({ text, size, top });
describe("a label that we do not know", () => {
  it("is called what its largest letters say", () => {
    expect(
      nameOn([
        line("HALSTED STREET", 0.02, 0.1),
        line("KENYA", 0.06, 0.3),
        line("KARIMIKUI", 0.055, 0.38),
        line("blackcurrant, tomato, lime", 0.015, 0.5),
        line("NET WT 12 OZ", 0.02, 0.9),
      ]),
    ).toBe("Kenya Karimikui");
    expect(nameOn([line("12 oz", 0.2, 0.1), line("340 g", 0.1, 0.2)])).toBeNull();
    expect(nameOn([])).toBeNull();
  });

  // Two by four inches: the name in 30 points, the coffee in 13, and the rest smaller (apps/roasters/src/print/stickers.ts).
  const sticker = (called: string) => [
    line(called, 0.2, 0.1),
    line("Ethiopia Guji Hambela", 0.09, 0.45),
    line("12 oz (340 g), Whole bean", 0.076, 0.55),
    line("Roasted April 20, 2027. Best Apr 27 to May 18", 0.066, 0.64),
    line("Paid. Blue Door Roasters, 2451 N Milwaukee Ave", 0.066, 0.88),
    line("EB-1042", 0.066, 0.88),
  ];
  it("our own sticker, on which a person is the largest word", () => {
    expect(nameOn(sticker("Dana K."))).toBe("Ethiopia Guji Hambela");
    expect(nameOn(sticker("Dana Kim"))).toBe("Ethiopia Guji Hambela");
    expect(readLabel(sticker("Dana K."), KNOWN, TODAY)).toMatchObject({
      coffee: { name: "Ethiopia Guji Hambela" },
      roastedOn: "2027-04-20",
      grams: 340,
    });
  });

  it("all of it at once", () => {
    const label = [
      line("Cedar & Sons", 0.02, 0.2),
      line("Colombia", 0.05, 0.4),
      line("Pink Bourbon", 0.05, 0.46),
      line("Roasted Apr 16", 0.02, 0.6),
      line("12oz", 0.02, 0.8),
    ];
    expect(readLabel(label, KNOWN, TODAY)).toEqual({
      coffee: PINK,
      name: "Colombia Pink Bourbon",
      roastedOn: "2027-04-16",
      grams: 340,
    });
    expect(readLabel(label, [], TODAY)).toMatchObject({ coffee: null, name: "Colombia Pink Bourbon" });
  });
});
