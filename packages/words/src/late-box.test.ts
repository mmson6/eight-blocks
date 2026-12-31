import { describe, expect, it } from "vitest";
import * as w from "./index";

// A box against its promise, "Fri, Apr 23 or Sat, Apr 24". USPS never says "late": it moves the day, or it says nothing for days.

const arrives = { from: "2027-04-23", until: "2027-04-24" };
const box = (today: string, expectedOn: string | null = null, status = "in_transit") => ({
  today,
  arrives,
  box: { status, expectedOn },
});

describe("a box on its way", () => {
  it("comes on the first promised day that is not over, or on the one that USPS names", () => {
    expect(w.comesOn(box("2027-04-22"))).toBe("2027-04-23");
    expect(w.comesOn(box("2027-04-24"))).toBe("2027-04-24");
    expect(w.comesOn(box("2027-04-22", "2027-04-24"))).toBe("2027-04-24");
    // The day that USPS named is over, too.
    expect(w.comesOn(box("2027-04-24", "2027-04-23"))).toBe("2027-04-24");
    expect(w.comesOn({ ...box("2027-04-22"), arrives: null })).toBeNull();
  });

  it("is in time until the last promised day is over", () => {
    for (const today of ["2027-04-21", "2027-04-23", "2027-04-24"]) expect(w.lateBox(box(today))).toBeNull();
    // USPS may name an earlier day, and miss it. We had promised another one.
    expect(w.lateBox(box("2027-04-24", "2027-04-23"))).toBeNull();
  });

  it("is late without a word from USPS, and counts from the promised day", () => {
    expect(w.lateBox(box("2027-04-25"))).toEqual({ days: 1, now: null, was: "2027-04-24" });
    expect(w.lateBox(box("2027-05-03"))?.days).toBe(9);
  });

  it("is late as soon as USPS says so, and names no day that is over", () => {
    const moved = { days: 4, now: "2027-04-28", was: "2027-04-24" };
    expect(w.lateBox(box("2027-04-21", "2027-04-28", "late"))).toEqual(moved);
    expect(w.lateBox(box("2027-04-28", "2027-04-28", "late"))).toEqual(moved);
    expect(w.lateBox(box("2027-04-29", "2027-04-28", "late"))).toEqual({ ...moved, days: 5, now: null });
  });

  it("is not late when it goes back, or when it is there", () => {
    for (const status of ["returning", "returned", "delivered", "label"])
      expect(w.lateBox(box("2027-05-03", null, status))).toBeNull();
    expect(w.comesBack(box("2027-04-22", null, "returning"))).toBe(true);
    expect(w.comesBack(box("2027-04-22"))).toBe(false);
  });

  it("is said in words", () => {
    expect(w.daysLate(1)).toBe("One day late");
    expect(w.daysLate(9)).toBe("Nine days late");
  });

  it("says who was late: the shop, or the mail", () => {
    const d = { was: "2027-04-24", today: "2027-04-22", shop: "Blue Door" };
    expect(w.whyLate({ ...d, leftLate: false })).toBe("USPS moved it from Saturday");
    expect(w.whyLate({ ...d, leftLate: true })).toBe(
      "Blue Door gave it to the mail later than planned. We had said Saturday",
    );
  });

  it("says a day that is known when they may choose, too", () => {
    expect(w.lateAsk(null, "2027-04-27")).toBe(
      "We are looking for it, and you do not have to wait for that.",
    );
    expect(w.lateAsk("2027-04-27", "2027-04-27")).toBe(
      "It should be there today, and you do not have to wait for that.",
    );
    expect(w.lateAsk("2027-04-28", "2027-04-27")).toBe(
      "It should be there on Wednesday, and you do not have to wait for that.",
    );
  });

  it("says when they can choose, and that nobody has to wait for a later day that USPS names", () => {
    const late = { now: null, asks: "2027-04-27", today: "2027-04-25", bags: 1 };
    expect(w.lateThen(late)).toBe(
      "If it is not here by Tue, Apr 27, you choose: a new bag or your money back.",
    );
    expect(w.lateThen({ ...late, now: "2027-04-26", bags: 2 })).toBe(
      "If it is not here by Tue, Apr 27, you choose: two new bags or your money back.",
    );
    expect(w.lateThen({ ...late, now: "2027-04-28", url: "https://x.example/o" })).toBe(
      "You do not have to wait for that: from Tue, Apr 27 on [you can choose](https://x.example/o) a new bag or your money back.",
    );
    // They were asked before, and wait all the same.
    expect(w.lateThen({ ...late, today: "2027-04-28" })).toBe(
      "If it does not come, we ask you once more what you want.",
    );
  });
});

describe("a roast that moved", () => {
  const d = {
    moved: ["Guji Hambela"],
    isAll: true,
    on: "2027-04-22",
    today: "2027-04-15",
    timeZone: "America/Chicago",
    ready: "2027-04-23T15:00:00.000Z",
    arrives: null,
  };
  it("names its bags, and when they are there", () => {
    expect(w.roastsNow(d)).toBe(
      "Your Guji Hambela now roasts Thu, Apr 22 and is ready Fri, Apr 23, 10:00 am.",
    );
    expect(w.roastsNow({ ...d, moved: ["Guji Hambela", "House Espresso"] })).toContain(
      "Your Guji Hambela and House Espresso now roast Thu, Apr 22 and are ready",
    );
    const arrives = { from: "2027-04-26", until: "2027-04-27" };
    expect(w.roastsNow({ ...d, ready: null, arrives })).toBe(
      "Your Guji Hambela now roasts Thu, Apr 22 and arrives Apr 26 to 27.",
    );
    expect(w.roastsNow({ ...d, ready: null })).toBe("Your Guji Hambela now roasts Thu, Apr 22.");
  });
  it("does not say of a bag from the shelf that it roasts", () => {
    expect(w.roastsNow({ ...d, isAll: false })).toBe(
      "Your Guji Hambela now roasts Thu, Apr 22, and your order is ready Fri, Apr 23, 10:00 am.",
    );
  });
});
