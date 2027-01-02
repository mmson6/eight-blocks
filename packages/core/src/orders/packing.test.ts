import { describe, expect, it } from "vitest";
import { bagsOfLine, inPackingOrder } from "./packing";

const line = (id: string, coffee: string, o: object = {}) => ({
  id,
  productId: coffee,
  name: coffee,
  grams: 340,
  grind: "whole_bean",
  quantity: 1,
  roastedOn: null,
  madeOf: [],
  ...o,
});
const inWords = (bags: ReturnType<typeof inPackingOrder>) =>
  bags.map((b) => `${b.coffee} ${b.grind} ${b.grams} ${b.name} ${b.n}/${b.of}`);

describe("the order in which somebody packs", () => {
  it("goes coffee by coffee as they are roasted, whole bean first, and counts the bags of each person", () => {
    const bags = [
      ...bagsOfLine("1", "Owen", line("a", "Guji")),
      ...bagsOfLine("1", "Owen", line("b", "Nyamasheke")),
      ...bagsOfLine("2", "Elena", line("c", "Marcala", { grams: 907 })),
      ...bagsOfLine("2", "Elena", line("d", "Guji")),
      ...bagsOfLine("3", "Priya", line("e", "Guji", { grind: "espresso" })),
      ...bagsOfLine("4", "Sam", line("f", "Marcala", { grind: "drip", quantity: 2 })),
    ];
    const places = new Map([
      ["Marcala", 1],
      ["Guji", 2],
    ]);
    expect(inWords(inPackingOrder(bags, (id) => places.get(id)))).toEqual([
      "Marcala whole_bean 907 Elena 1/2",
      "Marcala drip 340 Sam 1/2",
      "Marcala drip 340 Sam 2/2",
      "Guji whole_bean 340 Elena 2/2",
      "Guji whole_bean 340 Owen 1/2",
      "Guji espresso 340 Priya 1/1",
      "Nyamasheke whole_bean 340 Owen 2/2",
    ]);
  });

  it("gives every coffee of a set a bag of its own", () => {
    const set = line("s", "Two for the week", {
      quantity: 2,
      madeOf: [
        { productId: "Guji", name: "Guji", grams: 170 },
        { productId: "Marcala", name: "Marcala", grams: 170 },
      ],
    });
    expect(bagsOfLine("9", "Lee", set).map((b) => [b.coffee, b.bag])).toEqual([
      ["Guji", 1],
      ["Marcala", 2],
      ["Guji", 3],
      ["Marcala", 4],
    ]);
  });
});
