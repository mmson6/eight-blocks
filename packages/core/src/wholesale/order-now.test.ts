import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import {
  businessOrderIsOver,
  businessOrderIsRoasted,
  businessOrderIsToGo,
  businessOrderMayGo,
  businessOrderNow,
} from "./order-now";
import { businessRegularNow } from "./regular-now";

// A van leaves on the workday after the roast: roasted on Thursday, April 22, 2027, brought on Friday. Orders close on Wednesday at 6:00 pm in Chicago.

type Order = Parameters<typeof businessOrderNow>[0];
const placed: Order = {
  kind: "order",
  status: "placed",
  roastOn: plainDate("2027-04-22"),
  goesOutOn: plainDate("2027-04-23"),
  openUntil: new Date("2027-04-21T23:00:00Z"),
  lines: [{}, {}],
  outAt: null,
  ended: null,
};
const TUESDAY = "2027-04-20T15:00:00Z";
const SATURDAY = "2027-04-24T15:00:00Z";
const ended = (by: "company" | "roastery" | "clock", because: string | null, status: Order["status"]) => ({
  status,
  ended: { by, because },
});

describe("what is true about an order of a café right now", () => {
  it.each<[says: string, order: Partial<Order>, at: string, now: object, so: string]>([
    ["it can be changed", {}, TUESDAY, { is: "goes_out", on: "2027-04-23", roast: "open" }, "to go"],
    ["orders have closed", {}, "2027-04-21T23:00:00Z", { is: "goes_out", roast: "closed" }, "to go"],
    [
      "somebody has said the evening before that all of it is roasted",
      { lines: [{ roasted: TUESDAY }] },
      "2027-04-21T23:00:00Z",
      { is: "goes_out", roast: "over" },
      "to go, roasted, may leave",
    ],
    [
      "one of two coffees is roasted",
      { lines: [{ roasted: TUESDAY }, {}] },
      TUESDAY,
      { is: "goes_out", roast: "open" },
      "to go",
    ],
    [
      "the day of the roast",
      {},
      "2027-04-22T05:00:00Z",
      { isToday: false, roast: "today" },
      "to go, may leave",
    ],
    [
      "the day on which it leaves",
      {},
      "2027-04-23T15:00:00Z",
      { isToday: true, roast: "over" },
      "to go, roasted, may leave",
    ],
    [
      "nobody has said that it left",
      {},
      SATURDAY,
      { is: "was_due", on: "2027-04-23" },
      "to go, roasted, may leave",
    ],
    [
      "one roast in it is stopped",
      { lines: [{ isStopped: true }, {}] },
      SATURDAY,
      { is: "stays_in_shop" },
      "to go",
    ],
    [
      "its roast was called off",
      { roastOn: null, goesOutOn: null },
      TUESDAY,
      { is: "without_roast" },
      "to go",
    ],
    [
      "a first order waits for the yes to the account",
      { status: "asked" },
      TUESDAY,
      { withAccount: true },
      "",
    ],
    [
      "an event has an answer of its own",
      { status: "asked", kind: "event" },
      TUESDAY,
      { withAccount: false },
      "",
    ],
    [
      "it can be taken back for ten minutes",
      { status: "out", outAt: new Date(SATURDAY), lines: [{ isStopped: true }] },
      "2027-04-24T15:09:00Z",
      { is: "went_out", undoUntil: new Date("2027-04-24T15:10:00Z") },
      "roasted",
    ],
    [
      "and no longer",
      { status: "out", outAt: new Date(SATURDAY) },
      "2027-04-24T15:10:00Z",
      { is: "went_out", undoUntil: null },
      "roasted",
    ],
    [
      "the roaster said no",
      ended("roastery", "We are full.", "declined"),
      TUESDAY,
      { is: "declined" },
      "over",
    ],
    ["it said nothing", ended("clock", "no_answer", "declined"), TUESDAY, { is: "no_answer" }, "over"],
    [
      "its roast was called off before an answer: that is no “no”",
      ended("clock", "no_roast", "declined"),
      TUESDAY,
      { is: "called_off", by: "clock", because: "no_roast" },
      "over",
    ],
  ])("%s", (_, order, at, now, so) => {
    const is = businessOrderNow({ ...placed, ...order }, new Date(at), "America/Chicago", "shop");
    expect(is).toMatchObject(now);
    const all = {
      "to go": businessOrderIsToGo(is),
      roasted: businessOrderIsRoasted(is),
      "may leave": businessOrderMayGo(is),
      over: businessOrderIsOver(is),
    };
    expect(
      Object.entries(all)
        .flatMap(([what, isSo]) => (isSo ? [what] : []))
        .join(", "),
    ).toBe(so);
  });

  it("a business reads nothing of a stop before we have told it", () => {
    const order = { ...placed, lines: [{ isStopped: true }] };
    expect(businessOrderNow(order, new Date(TUESDAY), "America/Chicago", "company").is).toBe("goes_out");
  });
});

describe("what is true about a regular order of a café right now", () => {
  const next = { ...placed, number: "W-2001", getsThere: "delivery" as const };
  const active = { status: "active" as const, pausedUntil: null, isAllOver: false, next, lastDay: null };
  const paused = { ...active, status: "paused" as const, next: null };
  it.each<[says: string, facts: Partial<Parameters<typeof businessRegularNow>[0]>, at: string, now: object]>([
    ["the next one can be changed", {}, TUESDAY, { is: "next_is_planned", changeUntil: placed.openUntil }],
    ["orders for it have closed", {}, SATURDAY, { is: "next_is_planned", changeUntil: null }],
    ["its roast is not known yet", { next: null }, TUESDAY, { is: "looks_for_a_roast" }],
    [
      "the roaster leaves before that",
      { next: null, lastDay: plainDate("2027-04-21") },
      TUESDAY,
      { is: "shop_leaves" },
    ],
    ["they paused it", paused, TUESDAY, { is: "paused", until: null }],
    ["nothing in it comes back: it waits", { ...paused, isAllOver: true }, TUESDAY, { is: "coffee_is_over" }],
    [
      "they paused it until a day, and another coffee would not end that",
      { ...paused, isAllOver: true, pausedUntil: plainDate("2027-05-10") },
      TUESDAY,
      { is: "paused", until: "2027-05-10" },
    ],
  ])("%s", (_, facts, at, now) => {
    expect(businessRegularNow({ ...active, ...facts }, new Date(at))).toMatchObject(now);
  });
});
