import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { whatItMeans } from "./box-news";

const day = plainDate;
const order = { promisedUntil: day("2027-04-19"), from: "60622", to: "60647-1234" };
const onItsWay = { isReturning: false, expectedOn: day("2027-04-19") };
const goingBack = { ...onItsWay, isReturning: true };
const news = (
  kind: "moving" | "delivered" | "returning" | "other",
  more: { note?: string; expectedOn?: string; postalCode?: string } = {},
) => ({
  kind,
  note: more.note ?? null,
  expectedOn: more.expectedOn ? day(more.expectedOn) : null,
  postalCode: more.postalCode ?? null,
});

describe("what the mail says about a box", () => {
  it("is on its way, until its day is after the last one that we promised", () => {
    expect(whatItMeans(news("moving"), onItsWay, order)).toBe("moving");
    expect(whatItMeans(news("moving", { expectedOn: "2027-04-19" }), onItsWay, order)).toBe("moving");
    expect(whatItMeans(news("moving", { expectedOn: "2027-04-20" }), onItsWay, order)).toBe("late");
  });
  it("stays late when the next scan names no day, and is on time again when the day moves back", () => {
    const late = { ...onItsWay, expectedOn: day("2027-04-21") };
    expect(whatItMeans(news("moving"), late, order)).toBe("late");
    expect(whatItMeans(news("moving", { expectedOn: "2027-04-19" }), late, order)).toBe("moving");
  });
  it("is late for nobody to whom we promised no day", () => {
    const none = { ...order, promisedUntil: null };
    expect(whatItMeans(news("moving", { expectedOn: "2027-05-20" }), onItsWay, none)).toBe("moving");
  });
  it("“delivered” after “return to sender” is at the shop again", () => {
    expect(whatItMeans(news("delivered"), onItsWay, order)).toBe("delivered");
    expect(whatItMeans(news("delivered"), goingBack, order)).toBe("returned");
    expect(whatItMeans(news("delivered", { postalCode: "60622" }), goingBack, order)).toBe("returned");
  });
  it("knows it from their words, too, if we have missed the turn", () => {
    const words = { note: "Delivered, To Original Sender" };
    expect(whatItMeans(news("delivered", words), onItsWay, order)).toBe("returned");
  });
  it("was brought all the same, if the last scan was where the customer lives", () => {
    expect(whatItMeans(news("delivered", { postalCode: "60647" }), goingBack, order)).toBe("delivered");
    // Both live in the same ZIP code, so it says nothing.
    const near = { ...order, to: "60622" };
    expect(whatItMeans(news("delivered", { postalCode: "60622" }), goingBack, near)).toBe("returned");
  });
  it("a scan on the way back is not a box on its way to the customer", () => {
    expect(whatItMeans(news("moving", { expectedOn: "2027-04-25" }), goingBack, order)).toBe("returning");
    expect(whatItMeans(news("returning"), goingBack, order)).toBe("returning");
    expect(whatItMeans(news("other"), goingBack, order)).toBe("other");
  });
});
