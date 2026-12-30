import { describe, expect, it } from "vitest";
import { plainDate } from "../../shared/plain-date";
import { awaitedOn, dayOfTrip, isAsked, isAwaited, isMissing, roastedOnOf } from "./one-trip";

const [TUE, THU] = [plainDate("2027-04-20"), plainDate("2027-04-22")];
const bag = (
  roastedOn: typeof TUE | null,
  more: Partial<Record<"quantity" | "replaced" | "moneyBack", number>> = {},
) => ({
  roastedOn,
  quantity: 1,
  replaced: 0,
  moneyBack: 0,
  ...more,
});
const roast = (id: string, roastOn: typeof TUE, orderBy: string) => ({
  id,
  roastOn,
  orderBy: new Date(orderBy),
});
const tue = roast("tue", TUE, "2027-04-19T23:00:00Z");
const thu = roast("thu", THU, "2027-04-21T23:00:00Z");

describe("one trip for bags from two roasts", () => {
  it("waits for a bag until it is roasted, paid back, or replaced", () => {
    expect(isAwaited(bag(null))).toBe(true);
    expect(isAwaited(bag(TUE))).toBe(false);
    expect(isAwaited(bag(null, { moneyBack: 1 }))).toBe(false);
    expect(isAwaited(bag(null, { quantity: 2, replaced: 1 }))).toBe(true);
  });

  it("has a day of its own only when nothing is awaited any more, and that is the later one", () => {
    expect(roastedOnOf([bag(TUE), bag(null)])).toBeNull();
    expect(roastedOnOf([bag(THU), bag(TUE)])).toBe(THU);
    expect(roastedOnOf([bag(TUE), bag(null, { moneyBack: 1 })])).toBe(TUE);
    expect(roastedOnOf([])).toBeNull();
  });

  it("a bag in no roast and without a day is one that nobody can make", () => {
    const there = { ...bag(TUE), roastId: null };
    const gone = { ...bag(null), roastId: null };
    expect([there, gone, { ...bag(null), roastId: "tue" }].map(isAsked)).toEqual([false, true, false]);
    expect(isMissing([gone])).toBe(true);
    expect(isMissing([gone, there])).toBe(false);
    // The money for it went back, and the other one is there.
    expect(isMissing([{ ...gone, moneyBack: 1 }, there])).toBe(false);
    expect(isMissing([])).toBe(false);
  });

  it("the shop is asked about the first roast that it has not confirmed", () => {
    const order = (guji: typeof TUE | null, brazil: typeof TUE | null) => ({
      roastOn: THU,
      items: [
        { ...bag(brazil), roastOn: THU },
        { ...bag(guji), roastOn: TUE },
      ],
    });
    expect(awaitedOn(order(null, null))).toBe(TUE);
    expect(awaitedOn(order(TUE, null))).toBe(THU);
    // Thursday is done, and somebody has forgotten to say it for Tuesday.
    expect(awaitedOn(order(null, THU))).toBe(TUE);
    expect(awaitedOn(order(TUE, THU))).toBe(THU);
  });

  it("the later roast decides the day, and changes end with the first one", () => {
    const both = [
      { roast: thu, isAwaited: true },
      { roast: tue, isAwaited: true },
    ];
    expect(dayOfTrip(both)).toEqual({ last: thu, changeUntil: tue.orderBy });
    // The bag from Tuesday is there. Nobody cancels it any more.
    expect(
      dayOfTrip([
        { roast: thu, isAwaited: true },
        { roast: tue, isAwaited: false },
      ]),
    ).toEqual({
      last: thu,
      changeUntil: tue.orderBy,
    });
    expect(dayOfTrip([{ roast: tue, isAwaited: false }])).toBeNull();
  });
});
