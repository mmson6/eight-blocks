import { describe, expect, it } from "vitest";
import {
  centsOf,
  differences,
  type FoundCoffee,
  foundInFeed,
  foundInSheet,
  gramsOf,
  guessColumns,
  notesFrom,
  plainWords,
} from "./import";

describe("what a bag weighs", () => {
  it.each([
    ["12oz", 340],
    ["12 oz / Whole Bean", 340],
    ["2 lb bag", 907],
    ["Five pounds", 2268],
    ["1/2 lb", 227],
    ["340g", 340],
    ["1 kg", 1000],
    ["250 gr", 250],
  ])("%s is %d grams", (label, grams) => expect(gramsOf(label)).toBe(grams));
  it.each(["bag", "lg", "Default Title", "0 oz", "12", "300 lb"])("%s says nothing", (label) =>
    expect(gramsOf(label)).toBeNull(),
  );
});

it("reads prices as people write them", () => {
  expect(["$22.00", "22", "1,234.50", "18,50", "free", "0", ""].map(centsOf)).toEqual([
    2200,
    2200,
    123450,
    1850,
    null,
    null,
    null,
  ]);
});

describe("notes in a text", () => {
  it.each([
    ["A natural lot. Notes of jasmine, peach and black tea.", ["jasmine", "peach", "black tea"]],
    ["Tasting Notes: Milk Chocolate / Almond / Fig", ["milk chocolate", "almond", "fig"]],
    ["We taste hints of cherry & cocoa", ["cherry", "cocoa"]],
    ["Roasted on Tuesday", []],
  ])("%s", (text, notes) => expect(notesFrom(text)).toEqual(notes));
});

it("takes the tags out of a text and keeps its lines", () => {
  expect(plainWords("<p>Jasmine &amp; peach.</p><p>Don&#39;t  rush<br>it</p>")).toBe(
    "Jasmine & peach.\nDon’t rush\nit",
  );
});

const feed = [
  {
    id: 1,
    title: "Ethiopia Guji Hambela",
    product_type: "Coffee",
    tags: ["single origin"],
    body_html: "<p>Tasting notes: jasmine, peach, black tea</p>",
    images: [{ src: "https://cdn.example/guji.jpg" }],
    variants: [
      { title: "12 oz / Whole Bean", price: "22.00", available: true },
      { title: "12 oz / Drip", price: "22.50", available: true },
      { title: "2 lb / Whole Bean", price: "52.00", available: false },
    ],
  },
  {
    id: 2,
    title: "Blue Door Mug",
    product_type: "Merch",
    variants: [{ title: "Default Title", price: "16.00" }],
  },
  { id: 3, title: "Gift Card", product_type: "Gift Card", variants: [{ title: "$25", price: "25.00" }] },
  { id: 4, title: "House Espresso", tags: "coffee, dark roast", variants: [{ title: "lg", price: "42.00" }] },
  {
    id: 5,
    title: "Honduras Marcala, 12 oz",
    body_html: "A classic.",
    variants: [{ title: "Default Title", price: "20" }],
  },
  { id: 6, title: "A sample", product_type: "Coffee", variants: [{ title: "2 oz", price: "0.00" }] },
];

describe("the product list of a store", () => {
  const found = foundInFeed(feed);
  it("finds the coffees and leaves the rest out", () => {
    expect(found.coffees.map((c) => c.name)).toEqual([
      "Ethiopia Guji Hambela",
      "House Espresso",
      "Honduras Marcala, 12 oz",
    ]);
    expect(found.skipped).toEqual(["Blue Door Mug", "Gift Card", "A sample"]);
    expect(found).toMatchObject({ lines: 8, coffeeLines: 5, unclear: ["lg"] });
  });
  it("makes one size of all its grinds, at the price of the whole beans", () => {
    expect(found.coffees[0]).toMatchObject({
      ref: "shopify:1",
      taste: "fruity_bright",
      notes: ["jasmine", "peach", "black tea"],
      photo: "https://cdn.example/guji.jpg",
      sizes: [
        { grams: 340, cents: 2200, available: true },
        { grams: 907, cents: 5200, available: false },
      ],
    });
  });
  it("asks when the words say nothing, and remembers what a size weighs", () => {
    expect(found.coffees[1]).toMatchObject({ taste: "bold_dark", sizes: [{ label: "lg", grams: null }] });
    expect(found.coffees[2]).toMatchObject({ taste: null, sizes: [{ grams: 340, cents: 2000 }] });
    const again = foundInFeed(feed, { LG: 907 });
    expect(again.unclear).toEqual([]);
    expect(again.coffees[1]?.sizes[0]?.grams).toBe(907);
  });
});

describe("a file", () => {
  it("knows the columns of the usual systems", () => {
    const of = (columns: string[]) =>
      Object.fromEntries(Object.entries(guessColumns(columns)).filter(([, v]) => v !== "leave_out"));
    expect(of(["Token", "Item Name", "Variation Name", "SKU", "Description", "Categories", "Price"])).toEqual(
      {
        "Item Name": "name",
        "Variation Name": "size",
        Description: "description",
        Price: "price",
      },
    );
    expect(of(["Handle", "Title", "Body (HTML)", "Option1 Value", "Variant Price", "Price"])).toEqual({
      Title: "name",
      "Body (HTML)": "description",
      "Option1 Value": "size",
      "Variant Price": "price",
    });
    expect(of(["ID", "Type", "Name", "Regular price", "Attribute 1 value(s)"])).toEqual({
      Name: "name",
      "Regular price": "price",
      "Attribute 1 value(s)": "size",
    });
  });
  it("puts the lines of one coffee together, also when the name stands only once", () => {
    const sheet = {
      columns: ["Handle", "Title", "Option1 Value", "Variant Price", "Type"],
      rows: [
        ["guji", "Guji Hambela", "12oz", "22.00", "Coffee"],
        ["guji", "", "2lb", "52.00", ""],
        ["", "", "", "", ""],
        ["mug", "Blue Door Mug", "", "16.00", "Gear"],
        ["house", "House Blend", "bag", "18.00", "Coffee"],
      ],
    };
    const found = foundInSheet(sheet, guessColumns(sheet.columns));
    expect(found.coffees).toMatchObject([
      { ref: "file:guji", name: "Guji Hambela", sizes: [{ grams: 340 }, { grams: 907 }] },
      { ref: "file:house", sizes: [{ label: "bag", grams: null, cents: 1800 }] },
    ]);
    expect(found).toMatchObject({ skipped: ["Blue Door Mug"], unclear: ["bag"], coffeeLines: 3 });
  });
});

describe("their own store the next night", () => {
  const there = (over: Partial<FoundCoffee>): FoundCoffee => ({
    ref: "shopify:1",
    name: "Guji",
    taste: null,
    notes: [],
    description: null,
    photo: null,
    sizes: [{ label: "12 oz", grams: 340, cents: 2200, available: true }],
    ...over,
  });
  const here = {
    id: "a",
    ref: "shopify:1",
    name: "Guji",
    saleState: "on_sale" as const,
    sizes: [{ grams: 340, cents: 2200 }],
  };
  it("says nothing when nothing changed", () => expect(differences([there({})], [here])).toEqual([]));
  it("names a price, a coffee that is sold out, back, gone or new", () => {
    const size = (o: object) => [{ label: "12 oz", grams: 340, cents: 2200, available: true, ...o }];
    expect(differences([there({ sizes: size({ cents: 2300 }) })], [here])).toMatchObject([
      { kind: "price", here: 2200, there: 2300 },
    ]);
    expect(differences([there({ sizes: size({ available: false }) })], [here])).toMatchObject([
      { kind: "sold_out" },
    ]);
    expect(differences([there({})], [{ ...here, saleState: "sold_out" }])).toMatchObject([{ kind: "back" }]);
    expect(differences([], [here])).toMatchObject([{ kind: "gone", coffeeId: "a" }]);
    expect(differences([there({}), there({ ref: "shopify:9", name: "New" })], [here])).toMatchObject([
      { kind: "new_coffee", ref: "shopify:9" },
    ]);
  });
});
