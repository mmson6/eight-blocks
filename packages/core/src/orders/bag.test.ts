import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import { lineNow, type OnSale, type OpenRoast, type Take, tripsOf, type Wish } from "./bag";

const d = plainDate;
const now = new Date("2027-04-15T14:00:00Z");
const roast = (day: string, orderBy: string, room: number | null = null): OpenRoast => ({
  id: day,
  roastOn: d(day),
  orderBy: new Date(orderBy),
  pickupFrom: new Date(`${day}T15:00:00Z`),
  boxesLeaveAt: new Date(`${day}T22:00:00Z`),
  room,
});
const tue = roast("2027-04-20", "2027-04-19T23:00:00Z");
const next = roast("2027-04-27", "2027-04-26T23:00:00Z");
const guji: OnSale = {
  price: cents(2200),
  grinds: ["whole_bean", "drip"],
  state: "on_sale",
  shopTakesOrders: true,
  shelf: null,
  roasts: [tue, next],
};
const wish: Wish = {
  variantId: "v",
  grind: "drip",
  quantity: 1,
  from: "roast",
  saw: { priceCents: 2200, day: d("2027-04-20") },
};
const marcala: OnSale = { ...guji, shelf: { bags: 3, roastedOn: d("2027-04-13") } };

describe("the bag, looked at again", () => {
  it("nothing changed", () => {
    expect(lineNow(wish, guji, now)).toEqual({
      price: 2200,
      grind: "drip",
      quantity: 1,
      take: { from: "roast", roast: tue },
      problem: null,
      instead: null,
      changed: [],
    });
  });

  it("the roast has closed: the next one, and we say so", () => {
    const line = lineNow(wish, guji, new Date("2027-04-19T23:00:00Z"));
    expect(line.take).toEqual({ from: "roast", roast: next });
    expect(line.changed).toEqual([{ what: "day", was: "2027-04-20", now: "2027-04-27" }]);
  });

  it("the roast is full: the next one. Bags in other lines of this bag need room too", () => {
    const tight = { ...guji, roasts: [{ ...tue, room: 2 }, next] };
    expect(lineNow({ ...wish, quantity: 2 }, tight, now).take).toMatchObject({ roast: { id: "2027-04-20" } });
    expect(lineNow({ ...wish, quantity: 3 }, tight, now).take).toMatchObject({ roast: { id: "2027-04-27" } });
    const line = lineNow(wish, tight, now, new Map([["2027-04-20", 2]]));
    expect(line.take).toMatchObject({ roast: { id: "2027-04-27" } });
  });

  it("a gift waits for the roast that was picked, and never takes an earlier one", () => {
    const later = guji.roasts[1];
    const day = later?.roastOn ?? d("2027-04-27");
    expect(lineNow({ ...wish, saw: null, notBefore: day }, guji, now).take).toEqual({
      from: "roast",
      roast: later,
    });
    expect(lineNow({ ...wish, saw: null, notBefore: d("2028-01-01") }, guji, now).problem).toBe("sold_out");
  });

  it("no roast left: sold out", () => {
    expect(lineNow(wish, { ...guji, roasts: [] }, now)).toMatchObject({ take: null, problem: "sold_out" });
    expect(lineNow(wish, { ...guji, state: "season_over" }, now)).toMatchObject({ problem: "sold_out" });
  });

  it("a ready bag is gone, and the next roast makes it", () => {
    const shelf: Wish = { ...wish, from: "shelf", saw: { priceCents: 2200, day: d("2027-04-13") } };
    expect(lineNow(shelf, marcala, now)).toMatchObject({
      take: { from: "shelf", roastedOn: "2027-04-13" },
      changed: [],
    });
    expect(lineNow(shelf, guji, now)).toMatchObject({ problem: "sold_out", instead: { id: "2027-04-20" } });
    // The coffee is marked as sold out, but bags on the shelf can still go.
    expect(lineNow(shelf, { ...marcala, state: "sold_out" }, now)).toMatchObject({ problem: null });
    expect(lineNow(shelf, { ...marcala, state: "sold_out", shelf: null }, now)).toMatchObject({
      problem: "sold_out",
      instead: null,
    });
  });

  it("fewer ready bags than wanted", () => {
    const shelf: Wish = { ...wish, from: "shelf", quantity: 5, saw: null };
    expect(lineNow(shelf, marcala, now)).toMatchObject({
      quantity: 3,
      changed: [{ what: "fewer", was: 5, now: 3 }],
      instead: { id: "2027-04-20" },
    });
    expect(lineNow(shelf, marcala, now, new Map([["shelf", 3]])).problem).toBe("sold_out");
  });

  it("another price, and a grind that is not offered any more", () => {
    const line = lineNow({ ...wish, grind: "espresso" }, { ...guji, price: cents(2300) }, now);
    expect(line.grind).toBe("whole_bean");
    expect(line.changed).toEqual([
      { what: "price", was: 2200, now: 2300 },
      { what: "grind", was: "espresso" },
    ]);
  });

  it("the coffee, the size or the shop is gone", () => {
    expect(lineNow(wish, { ...guji, state: "gone" }, now).problem).toBe("gone");
    expect(lineNow(wish, { ...guji, state: "size_gone" }, now).problem).toBe("size_gone");
    expect(lineNow(wish, { ...guji, shopTakesOrders: false }, now).problem).toBe("shop_paused");
  });
});

describe("one trip or two", () => {
  const line = (take: Take, name: string) => ({ take, name });
  const ready = line({ from: "shelf", roastedOn: d("2027-04-13") }, "marcala");
  const tuesday = line({ from: "roast", roast: tue }, "guji");
  const later = line({ from: "roast", roast: next }, "rwanda");

  it("one trip on the later date, and changes end with the first roast that closes", () => {
    expect(tripsOf([ready, tuesday, later], "one")).toEqual([
      { lines: [ready, tuesday, later], roast: next, changeUntil: tue.orderBy },
    ]);
  });

  it("two trips are an order for each date, the ready one first", () => {
    expect(tripsOf([tuesday, ready], "two")).toEqual([
      { lines: [ready], roast: null, changeUntil: null },
      { lines: [tuesday], roast: tue, changeUntil: tue.orderBy },
    ]);
  });

  it("nothing in it is no order", () => {
    expect(tripsOf([], "one")).toEqual([]);
  });
});
