import { describe, expect, it } from "vitest";
import { typeKey } from "../coffees/keys";
import { toOurs } from "../links";
import { hoursFrom, startOf } from "./hour-rules";
import { tabletCode } from "./tablet-code";

const [NINE, NOON, ONE, FIVE] = [540, 720, 780, 1020];
const week = [
  { weekday: 3, opens: NINE, closes: NOON },
  { weekday: 3, opens: ONE, closes: FIVE },
  { weekday: 4, opens: NINE, closes: FIVE },
];

describe("the hours of one day", () => {
  it("knows a break in the middle, and begins a closed day with the hours of another", () => {
    expect(startOf(week, 3)).toEqual({ isOpen: true, opens: NINE, closes: FIVE, pause: [NOON, ONE] });
    expect(startOf(week, 1)).toEqual({ isOpen: false, opens: NINE, closes: NOON, pause: null });
    expect(startOf([], 1)).toMatchObject({ isOpen: false, opens: 480, closes: 900 });
  });
  it("changes these days, and leaves the others", () => {
    const h = { isOpen: true, opens: NINE, closes: FIVE, pause: null };
    expect(hoursFrom(week, [3], h)).toEqual([
      { weekday: 4, opens: NINE, closes: FIVE },
      { weekday: 3, opens: NINE, closes: FIVE },
    ]);
    expect(hoursFrom(week, [3], { ...h, isOpen: false })).toEqual([
      { weekday: 4, opens: NINE, closes: FIVE },
    ]);
    expect(hoursFrom(week, [4], { ...h, pause: [NOON, ONE] }).filter((x) => x.weekday === 4)).toHaveLength(2);
  });
});

it("types a number key by key", () => {
  const typed = (...keys: string[]) => keys.reduce((text, key) => typeKey(text, key), "");
  expect(typed("0", "4", ".", "3", "8")).toBe("4.3");
  expect(typed(".", "5")).toBe("0.5");
  expect(typed("1", "2", "back", "back", "back")).toBe("");
  expect(typed("1", "2", "3", "4", "5", "6")).toBe("12345");
});

it("reads the code of a new tablet, and no other one", () => {
  expect(tabletCode("https://eightblocks.market/tablet/k7m2qx?from=qr")).toBe("K7M2QX");
  expect(tabletCode("https://eightblocks.market/pickup/K7M2QX")).toBeNull();
  expect(tabletCode("https://eightblocks.market/tablet/K7M2QXY")).toBeNull();
});

it("finds the page of the app behind an address of the website", () => {
  const at = (path: string) => String(toOurs(path, "blue-door"));
  expect(at("/roaster/blue-door/roasts/2027-04-22")).toBe("/roast?on=2027-04-22");
  expect(at("/roaster/blue-door/review/week?week=2027-04-12")).toBe("/week?of=2027-04-12");
  expect(at("/roaster/blue-door")).toBe("/");
  // What only the website has opens inside of the app.
  expect(at("/roaster/blue-door/tax")).toBe("/web?to=%2Ftax");
  // Another shop is no page of this one.
  expect(at("/roaster/blue-doors/orders")).not.toBe("/orders");
});
