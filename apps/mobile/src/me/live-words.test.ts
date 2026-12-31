import { describe, expect, it } from "vitest";
import type { Live } from "./live";
import { liveWords } from "./live-words";

const guji: Live = {
  number: "EB-1001",
  shop: "Blue Door Roasters",
  timeZone: "America/Chicago",
  coffee: "Ethiopia Guji Hambela",
  more: 0,
  photo: null,
  look: { color: "peach", bag: null },
  get: "pickup",
  state: "roasts",
  orderedOn: "2027-04-15",
  roastOn: "2027-04-20",
  pickupFrom: "2027-04-21T15:00:00.000Z",
  holdUntil: null,
  arrives: null,
  box: null,
  today: "2027-04-15",
};
const titles = (o: Partial<Live>): readonly string[] =>
  (["roasts", "roasted", "ready", "late"] as const).map((state) => liveWords({ ...guji, ...o, state }).title);

describe("the order above the tabs", () => {
  it("says what happens to one coffee", () => {
    expect(titles({})).toEqual([
      "Guji Hambela roasts Tuesday",
      "Guji Hambela is roasted",
      "Guji Hambela is ready",
      "Guji Hambela is not ready yet",
    ]);
    expect(liveWords({ ...guji, state: "on_the_way", get: "shipping" }).title).toBe(
      "Guji Hambela is on its way",
    );
    expect(liveWords({ ...guji, state: "late", get: "shipping" }).title).toBe(
      "Guji Hambela has not left yet",
    );
    expect(liveWords({ ...guji, roastOn: null }).title).toBe("Guji Hambela is ordered");
  });

  it("says it of several, and of bags from two roasts nothing that is wrong for one of them", () => {
    expect(titles({ more: 1 })).toEqual([
      "2 coffees roast by Tuesday",
      "2 coffees are roasted",
      "2 coffees are ready",
      "2 coffees are not ready yet",
    ]);
    expect(liveWords({ ...guji, more: 2, state: "on_the_way", get: "shipping" }).title).toBe(
      "3 coffees are on their way",
    );
    expect(liveWords({ ...guji, more: 2, state: "late", get: "shipping" }).title).toBe(
      "3 coffees have not left yet",
    );
    expect(liveWords({ ...guji, more: 1, roastOn: null }).title).toBe("2 coffees are ordered");
  });
});
