import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { afterADay, type BagAtHome, cupsIn, daysPerBag, leftAtHome, sayItRunsOut, whenGone } from "./at-home";

const d = plainDate;
const bag = (id: string, roastedOn: string, cupsLeft: number): BagAtHome => ({
  id,
  roastedOn: d(roastedOn),
  cupsLeft,
});

describe("cupsIn", () => {
  it.each([
    [340, 18], // 12 oz
    [907, 48], // 2 lb
    [170, 9], // 6 oz, one bag of a coffee set
  ])("%i g make about %i cups", (grams, cups) => {
    expect(cupsIn(grams)).toBe(cups);
  });
});

describe("daysPerBag", () => {
  it("is the answer to the question until there is a history", () => {
    expect(daysPerBag(7, [])).toBe(7);
    expect(daysPerBag(null, [{ on: d("2027-04-01"), cups: 18 }])).toBe(14);
  });
  it("learns from three deliveries over three weeks", () => {
    // 36 cups every two weeks: a bag a week, whatever the answer was.
    const arrivals = ["2027-04-05", "2027-04-19", "2027-05-03"].map((on) => ({ on: d(on), cups: 36 }));
    expect(daysPerBag(30, arrivals)).toBe(7);
  });
  it("does not learn from three bags in one week", () => {
    const arrivals = ["2027-04-05", "2027-04-07", "2027-04-09"].map((on) => ({ on: d(on), cups: 18 }));
    expect(daysPerBag(14, arrivals)).toBe(14);
  });
});

describe("whenGone", () => {
  it("drinks the oldest roast first, as the Shelf shows it on Apr 27", () => {
    const gone = whenGone([bag("guji", "2027-04-20", 16), bag("pink", "2027-04-16", 15)], 7, d("2027-04-27"));
    expect(gone.runsOutOn.get("pink")).toBe("2027-05-03");
    expect(gone.runsOutOn.get("guji")).toBe("2027-05-09");
    expect(gone.allGoneOn).toBe("2027-05-09");
  });
  it("does not count a bag past its best: Today on Apr 15", () => {
    const gone = whenGone([bag("hue", "2027-03-11", 3), bag("pink", "2027-03-26", 8)], 7, d("2027-04-15"));
    expect(gone.runsOutOn.has("hue")).toBe(false);
    expect(gone.allGoneOn).toBe("2027-04-18"); // Sunday, about 3 days left
  });
  it("has no day when nothing is at home", () => {
    expect(whenGone([], 7, d("2027-04-15")).allGoneOn).toBeNull();
    // Of two from the same roast the open one goes first, also if the other one came later.
    const two = whenGone([bag("new", "2027-04-20", 36), bag("open", "2027-04-20", 14)], 14, d("2027-04-24"));
    expect([...two.runsOutOn.keys()]).toEqual(["open", "new"]);
  });
});

describe("afterADay", () => {
  it("takes a day's cups off the oldest roast, then off the next", () => {
    const [guji, pink] = afterADay(
      [bag("guji", "2027-04-20", 16), bag("pink", "2027-04-16", 1)],
      7,
      d("2027-04-27"),
    );
    expect(pink?.cupsLeft).toBe(0);
    expect(guji?.cupsLeft).toBe(14.4); // 18 / 7 = 2.57 cups a day, 1 of them from the last of the Pink
  });
  it("does not count a cup twice that the brew timer counted", () => {
    const [pink] = afterADay([bag("pink", "2027-04-16", 15)], 7, d("2027-04-27"), 3);
    expect(pink?.cupsLeft).toBe(15);
  });
});

describe("sayItRunsOut", () => {
  const dana = {
    today: d("2027-04-15"),
    allGoneOn: d("2027-04-18"),
    onItsWay: false,
    nextArrival: d("2027-04-19"),
  };
  it("says it three days before, when a roast still arrives in time", () => {
    expect(sayItRunsOut(dana)).toBe(true);
  });
  it("is quiet when a bag is on its way, when nothing arrives in time, and when there is enough", () => {
    expect(sayItRunsOut({ ...dana, onItsWay: true })).toBe(false);
    expect(sayItRunsOut({ ...dana, nextArrival: d("2027-04-22") })).toBe(false);
    expect(sayItRunsOut({ ...dana, nextArrival: null })).toBe(false);
    expect(sayItRunsOut({ ...dana, allGoneOn: d("2027-04-20") })).toBe(false);
    expect(sayItRunsOut({ ...dana, allGoneOn: null })).toBe(false);
  });
});

describe("leftAtHome", () => {
  const had = (id: string, roastedOn: string, since: string, cups = 18) => ({
    ...bag(id, roastedOn, cups),
    since: d(since),
  });
  it("counts the days since somebody had it", () => {
    // Picked up on April 3, and a bag lasts two weeks. Twelve days later a seventh of it is left.
    const [left] = leftAtHome([had("hue", "2027-04-01", "2027-04-03")], 14, d("2027-04-15"));
    expect(left?.cupsLeft).toBeCloseTo(18 - (12 * 18) / 14, 0);
    expect(whenGone([left as BagAtHome], 14, d("2027-04-15")).allGoneOn).toBe("2027-04-17");
  });
  it("opens the next bag when the first one is empty, and not before", () => {
    const bags = [had("a", "2027-03-30", "2027-04-01"), had("b", "2027-04-01", "2027-04-01")];
    const [a, b] = leftAtHome(bags, 7, d("2027-04-05"));
    expect(a?.cupsLeft).toBeLessThan(18);
    expect(b?.cupsLeft).toBe(18);
    const [a2, b2] = leftAtHome(bags, 7, d("2027-04-10"));
    expect(a2?.cupsLeft).toBe(0);
    expect(b2?.cupsLeft).toBeLessThan(18);
  });
  it("does not drink a bag that was not there yet", () => {
    const bags = [had("a", "2027-04-01", "2027-04-02"), had("b", "2027-03-20", "2027-04-12")];
    const [a, b] = leftAtHome(bags, 7, d("2027-04-13"));
    expect(a?.cupsLeft).toBe(0);
    expect(b?.cupsLeft).toBeGreaterThan(15);
  });
  it("is nothing without a bag, and nothing that comes tomorrow", () => {
    expect(leftAtHome([], 7, d("2027-04-15"))).toEqual([]);
    expect(leftAtHome([had("a", "2027-04-14", "2027-04-16")], 7, d("2027-04-15"))).toEqual([]);
  });
});
